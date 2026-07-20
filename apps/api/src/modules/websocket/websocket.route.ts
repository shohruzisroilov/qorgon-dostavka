import type { FastifyInstance } from 'fastify';
import { RealtimeCloseCode, RealtimeControl, type RealtimeReadyFrame } from '@qorgon/types';
import { resolveActiveRole } from '../auth/active-role.resolver';
import type { WebSocketLike } from './websocket.service';

/**
 * `GET /api/v1/ws` — real-time oqim.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  NEGA TOKEN QUERY STRING'DA EMAS
 *
 *  Ilgari ulanish `?token=<JWT>` bilan ochilardi. Query string:
 *    - nginx/ALB access log'iga TO'LIQ yoziladi (log'lar odatda uzoq
 *      saqlanadi va kengroq doiraga ochiq),
 *    - `Referer` header'i orqali uchinchi tomonga chiqib ketishi mumkin,
 *    - brauzer tarixida qoladi.
 *
 *  Endi ulanish anonim ochiladi va client BIRINCHI xabar sifatida
 *  `{ type: 'AUTH', token }` yuboradi — u WebSocket freym'i ichida
 *  ketadi, hech qaysi log'ga tushmaydi.
 *
 *  Auth kelmasa, ulanish `AUTH_WINDOW_MS` dan keyin yopiladi — aks holda
 *  autentifikatsiyasiz soketlar to'planib, resurs sarflab turardi.
 * ══════════════════════════════════════════════════════════════════════
 */

/** Auth freym'i shu vaqt ichida kelishi shart. */
const AUTH_WINDOW_MS = 10_000;
/** Auth'gacha qabul qilinadigan maksimal xabar hajmi (DoS himoyasi). */
const MAX_AUTH_FRAME_BYTES = 4096;

interface AuthFrame {
  type: string;
  token?: unknown;
  role?: unknown;
  /** Qayta ulanishda — oxirgi qabul qilingan `seq`. */
  lastSeq?: unknown;
}

export async function websocketRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/ws', { websocket: true }, (connection) => {
    const socket = connection.socket as unknown as WebSocketLike;
    let authenticated = false;

    const closeWith = (code: number, message: string): void => {
      try {
        socket.send(JSON.stringify({ type: RealtimeControl.ERROR, code, message }));
      } catch {
        // Soket allaqachon yopilgan bo'lishi mumkin — muhim emas.
      }
      socket.close(code, message);
    };

    const authTimer = setTimeout(() => {
      if (!authenticated) {
        closeWith(RealtimeCloseCode.AUTH_TIMEOUT, 'Auth frame kutildi');
      }
    }, AUTH_WINDOW_MS);
    authTimer.unref?.();

    socket.on('close', () => clearTimeout(authTimer));

    socket.on('message', (raw: Buffer | string) => {
      const text = typeof raw === 'string' ? raw : raw.toString('utf8');

      if (!authenticated && text.length > MAX_AUTH_FRAME_BYTES) {
        closeWith(RealtimeCloseCode.PROTOCOL_ERROR, 'Frame juda katta');
        return;
      }

      let frame: AuthFrame;
      try {
        frame = JSON.parse(text) as AuthFrame;
      } catch {
        closeWith(RealtimeCloseCode.PROTOCOL_ERROR, 'JSON emas');
        return;
      }

      // Heartbeat javobi — autentifikatsiyadan keyin doimiy keladi.
      if (frame.type === RealtimeControl.PONG) {
        fastify.webSocketService.markAlive(socket);
        return;
      }

      if (frame.type !== RealtimeControl.AUTH) {
        // Autentifikatsiyagacha boshqa hech narsa qabul qilinmaydi.
        if (!authenticated) {
          closeWith(RealtimeCloseCode.PROTOCOL_ERROR, 'Avval AUTH yuboring');
        }
        return;
      }

      if (authenticated) return; // takroriy AUTH — e'tiborsiz

      void authenticate(fastify, socket, frame, closeWith).then((ok) => {
        if (ok) {
          authenticated = true;
          clearTimeout(authTimer);
        }
      });
    });

    socket.on('error', (err: unknown) => {
      fastify.log.error({ err }, 'WS soket xatosi');
      clearTimeout(authTimer);
    });
  });
}

async function authenticate(
  fastify: FastifyInstance,
  socket: WebSocketLike,
  frame: AuthFrame,
  closeWith: (code: number, message: string) => void,
): Promise<boolean> {
  const token = typeof frame.token === 'string' ? frame.token : null;

  if (!token) {
    closeWith(RealtimeCloseCode.UNAUTHORIZED, 'Token yo\'q');
    return false;
  }

  try {
    const payload = await fastify.tokenService.verifyAccessToken(token);
    const identity = await fastify.identityService.loadIdentity(payload.sub);

    if (identity.isBlocked) {
      closeWith(RealtimeCloseCode.FORBIDDEN, 'Foydalanuvchi bloklangan');
      return false;
    }

    // Rol o'zgarishi/logout token'ni bekor qiladi. Buni SHU YERDA ham
    // tekshirish shart: HTTP so'rovdan farqli, WS ulanishi soatlab
    // ochiq turadi va eski token bilan ochilgan oqim eskirgan
    // huquqlar bilan ishlab ketishi mumkin.
    if (payload.ver !== identity.tokenVersion) {
      closeWith(RealtimeCloseCode.SESSION_REVOKED, 'Sessiya bekor qilingan');
      return false;
    }

    // `role` — client so'rovi, lekin u identity'ga qarshi tekshiriladi.
    // Foydalanuvchida bo'lmagan rol so'ralsa, resolver xato beradi.
    const activeRole = resolveActiveRole(
      identity,
      typeof frame.role === 'string' ? frame.role : undefined,
    );

    const lastSeq =
      typeof frame.lastSeq === 'number' && Number.isFinite(frame.lastSeq) && frame.lastSeq >= 0
        ? frame.lastSeq
        : undefined;

    const { replayCount, seq, flushReplay } = fastify.webSocketService.register({
      socket,
      identity: {
        userId: identity.userId,
        role: activeRole.role,
        courierId: activeRole.courierId,
        storeId: activeRole.storeId,
        neighborhoodId: activeRole.neighborhoodId,
      },
      authExpiresAtSeconds: payload.exp,
      resumeFromSeq: lastSeq,
    });

    const ready: RealtimeReadyFrame = {
      type: RealtimeControl.READY,
      seq,
      replayed: replayCount,
      heartbeatIntervalMs: 25_000,
    };

    socket.send(JSON.stringify(ready));
    // READY dan KEYIN — client shu paytdan boshlab event qabul qiladi.
    flushReplay();
    return true;
  } catch (err) {
    fastify.log.warn({ err }, 'WS autentifikatsiya muvaffaqiyatsiz');
    closeWith(RealtimeCloseCode.UNAUTHORIZED, 'Autentifikatsiya muvaffaqiyatsiz');
    return false;
  }
}
