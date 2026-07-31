import { useCallback, useEffect, useRef, useState } from 'react';
import {
  NON_RETRYABLE_CLOSE_CODES,
  RealtimeCloseCode,
  RealtimeControl,
  type RealtimeEnvelope,
  type RealtimeEventName,
} from '@qorgon/types';

/**
 * Real-time ulanish — yagona manba.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  NEGA QAYTA ULANISH SHUNCHAKI "QULAYLIK" EMAS
 *
 *  Ilova Telefon mini-app'ida ishlaydi. Foydalanuvchi ilovani fon'ga
 *  o'tkazsa, lift'ga kirsa yoki Wi-Fi'dan mobil internetga o'tsa —
 *  soket uziladi. Qayta ulanish bo'lmasa, kuryer "sizga yangi buyurtma"
 *  xabarini BUTUNLAY boy beradi va buyurtma muddati tugab ketadi.
 *
 *  Shuning uchun bu yerda uchta mexanizm bor:
 *    1. eksponensial backoff — server yiqilganda uni yana urib
 *       yiqitmaslik uchun (jitter bilan, hamma bir vaqtda urilmasin);
 *    2. `lastSeq` bilan tiklash — uzilish davomidagi event'lar
 *       server buferidan qaytariladi;
 *    3. heartbeat — "yarim o'lik" ulanishni aniqlash. TCP soket
 *       ochiq ko'rinib, aslida hech narsa o'tmayotgan holat mobil
 *       tarmoqlarda juda keng tarqalgan.
 * ══════════════════════════════════════════════════════════════════════
 */

const BASE_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
/** Server PING oralig'i 25s; undan uzoq sukut (35s) — ulanish o'lik. */
const SERVER_SILENCE_TIMEOUT_MS = 35_000;

export type RealtimeStatus = 'connecting' | 'connected' | 'disconnected' | 'unauthorized';

export interface RealtimeHandlers {
  /** Har bir domen event'i. */
  onEvent: (type: RealtimeEventName, data: unknown) => void;
  /**
   * Uzilishdan keyin qayta ulanildi.
   *
   * Tiklash buferi cheklangan (server 500 ta event saqlaydi) — uzoq
   * uzilishdan keyin uni ishonchli deb bo'lmaydi. Shu sababli bu yerda
   * to'liq qayta yuklash qilinadi.
   */
  onResync: () => void;
}

export function useRealtime(params: {
  /** `null` bo'lsa ulanilmaydi (login qilinmagan yoki mock rejim). */
  accessToken: string | null;
  /** Faol rol. Berilmasa server identity'dan sukut bo'yicha rolni tanlaydi. */
  role: string | undefined;
  handlers: RealtimeHandlers;
}): { status: RealtimeStatus } {
  const { accessToken, role } = params;
  const [status, setStatus] = useState<RealtimeStatus>('disconnected');

  // Handler'lar har render'da yangi funksiya bo'ladi. Ularni ref'da
  // saqlamasak, `useEffect` har render'da soketni uzib qayta ulardi.
  const handlersRef = useRef(params.handlers);
  handlersRef.current = params.handlers;

  const socketRef = useRef<WebSocket | null>(null);
  const lastSeqRef = useRef<number>(0);
  const attemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Effekt tozalangandan keyin qayta ulanishni to'xtatish uchun. */
  const activeRef = useRef(true);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    if (watchdogRef.current) clearTimeout(watchdogRef.current);
    reconnectTimerRef.current = null;
    watchdogRef.current = null;
  }, []);

  useEffect(() => {
    if (!accessToken) {
      setStatus('disconnected');
      return;
    }

    activeRef.current = true;

    const wsUrl =
      (import.meta.env.VITE_WS_URL as string) || 'ws://localhost:3000/api/v1/ws';

    /** Serverdan uzoq vaqt xabar kelmasa — ulanishni o'lik deb yopamiz. */
    const armWatchdog = (socket: WebSocket): void => {
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(() => {
        // `close()` odatiy `onclose` oqimini ishga tushiradi va u
        // qayta ulanishni rejalashtiradi.
        socket.close();
      }, SERVER_SILENCE_TIMEOUT_MS);
    };

    const connect = (): void => {
      if (!activeRef.current) return;

      setStatus('connecting');

      const socket = new WebSocket(wsUrl);
      socketRef.current = socket;

      socket.onopen = () => {
        // Token URL'da EMAS — birinchi freym sifatida yuboriladi, shunda
        // u proxy/nginx access log'iga tushmaydi.
        socket.send(
          JSON.stringify({
            type: RealtimeControl.AUTH,
            token: accessToken,
            role,
            // Uzilish davomidagi event'larni tiklash uchun.
            lastSeq: lastSeqRef.current || undefined,
          }),
        );
        armWatchdog(socket);
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        armWatchdog(socket);

        let frame: any;
        try {
          frame = JSON.parse(event.data);
        } catch {
          return; // buzuq freym — e'tiborsiz qoldiramiz
        }

        if (frame.type === RealtimeControl.PING) {
          socket.send(JSON.stringify({ type: RealtimeControl.PONG }));
          return;
        }

        if (frame.type === RealtimeControl.READY) {
          const wasReconnect = attemptRef.current > 0;
          attemptRef.current = 0;
          setStatus('connected');

          // Server buferi yetmagan bo'lishi mumkin — ishonchli yo'l
          // to'liq qayta yuklash.
          if (wasReconnect) handlersRef.current.onResync();
          return;
        }

        if (frame.type === RealtimeControl.ERROR) return;

        // Domen event'i.
        const envelope = frame as RealtimeEnvelope;
        if (typeof envelope.seq === 'number') {
          // Tartibsiz kelgan eski event holatni orqaga surmasligi kerak.
          if (envelope.seq <= lastSeqRef.current) return;
          lastSeqRef.current = envelope.seq;
        }

        handlersRef.current.onEvent(envelope.type, envelope.data);
      };

      socket.onclose = (event: CloseEvent) => {
        if (watchdogRef.current) clearTimeout(watchdogRef.current);

        if (!activeRef.current) return;

        // Bloklangan foydalanuvchi — qayta urinish faqat serverni
        // behuda yuklaydi, holat o'z-o'zidan o'zgarmaydi.
        if (NON_RETRYABLE_CLOSE_CODES.includes(event.code as never)) {
          setStatus('unauthorized');
          return;
        }

        setStatus('disconnected');

        // Token eskirgan/sessiya bekor qilingan: qayta ulanish
        // ma'noli, chunki `accessToken` yangilanganda bu effekt
        // qaytadan ishga tushadi va yangi token bilan ulanadi.
        const isAuthIssue =
          event.code === RealtimeCloseCode.UNAUTHORIZED ||
          event.code === RealtimeCloseCode.SESSION_REVOKED;

        // Deploy paytida hamma client bir vaqtda qaytib urilmasligi
        // uchun tasodifiy qo'shimcha (jitter).
        const attempt = attemptRef.current;
        attemptRef.current = attempt + 1;

        const backoff = Math.min(
          BASE_RECONNECT_DELAY_MS * 2 ** attempt,
          MAX_RECONNECT_DELAY_MS,
        );
        const jitter = Math.random() * backoff * 0.3;
        const delay = isAuthIssue ? Math.max(backoff, 2_000) : backoff + jitter;

        reconnectTimerRef.current = setTimeout(connect, delay);
      };

      socket.onerror = () => {
        // `onclose` baribir chaqiriladi — qayta ulanish o'sha yerda.
      };
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeRef.current) {
        const socket = socketRef.current;
        if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
          clearTimers();
          connect();
        } else if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send(JSON.stringify({ type: RealtimeControl.PONG }));
          } catch {
            socket.close();
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    connect();

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      activeRef.current = false;
      clearTimers();
      // 1000 — normal yopilish; server buni "ketdi" deb qabul qiladi.
      socketRef.current?.close(1000, 'Client navigating away');
      socketRef.current = null;
      setStatus('disconnected');
    };
  }, [accessToken, role, clearTimers]);

  return { status };
}
