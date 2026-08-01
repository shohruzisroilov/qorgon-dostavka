import type { FastifyBaseLogger } from 'fastify';
import type { Redis } from 'ioredis';
import {
  RealtimeCloseCode,
  RealtimeControl,
  RealtimeEvent,
  type RealtimeEnvelope,
  type RealtimeEventName,
} from '@qorgon/types';
import { keysForConnection, type AudienceKey, type ConnectionIdentity } from './audience';

const REDIS_PUBSUB_CHANNEL = 'ws:broadcast';

/**
 * Real-time transport qatlami.
 *
 * Bu klass FAQAT yetkazib berish bilan shug'ullanadi: kim ulangan, kimga
 * yuborish, uzilganda nima bo'ladi. Qaysi domen hodisasi kimga tegishli
 * ekani — `RealtimePublisher` ning ishi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  BIR NECHTA INSTANCE OGOHLANTIRISHI
 *
 *  Ulanishlar shu process xotirasida saqlanadi. API bir nechta nusxada
 *  ishlasa, 1-nusxaga ulangan kuryerga 2-nusxada chiqarilgan event
 *  YETIB BORMAYDI.
 *
 *  MVP uchun bu qabul qilingan (bitta instance). Gorizontal masshtablash
 *  paytida `publish` ni Redis pub/sub orqali barcha nusxalarga tarqatish
 *  kerak — `publish` shu maqsadda yagona chiqish nuqtasi qilib
 *  yozilgan, o'zgartirish faqat shu metodga tegadi.
 * ══════════════════════════════════════════════════════════════════════
 */

/** Heartbeat yuborish oralig'i. */
const HEARTBEAT_INTERVAL_MS = 25_000;
/** Shu vaqt ichida PONG kelmasa, ulanish o'lik deb topiladi. */
const HEARTBEAT_TIMEOUT_MS = 60_000;
/**
 * Qayta ulanishda tiklash uchun saqlanadigan event'lar soni.
 *
 * Mobil internet uzilishi odatda soniyalar bilan o'lchanadi; 500 ta
 * event butun tizim bo'ylab bir necha daqiqani qoplaydi. Undan uzoq
 * uzilishda client baribir to'liq `loadDashboardData()` qiladi.
 */
const REPLAY_BUFFER_SIZE = 500;

/**
 * Buferga YOZILMAYDIGAN event'lar.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu muhim
 *
 *  `ORDER_TIMER_TICK` har 30 soniyada, kutayotgan HAR BIR buyurtma
 *  uchun alohida chiqariladi. 100 ta kutayotgan buyurtma bo'lsa, bu
 *  daqiqasiga ~200 ta event — ya'ni 500 o'rinli bufer ikki yarim
 *  daqiqada faqat tick'lar bilan to'ladi va "yangi buyurtma keldi",
 *  "kuryer qabul qildi" kabi HAQIQIY event'lar undan siqib chiqariladi.
 *
 *  Natijada qayta ulangan foydalanuvchi aynan o'zi uchun muhim bo'lgan
 *  event'ni tiklay olmaydi — ya'ni bufer o'z vazifasini bajarmaydi.
 *
 *  Tick'ning tiklanishi baribir keraksiz: u tez eskiradi va client
 *  keyingi tick'da (30 soniyadan kechiktirmay) server qiymatiga
 *  tenglashadi.
 * ══════════════════════════════════════════════════════════════════════
 */
const EPHEMERAL_EVENTS: ReadonlySet<RealtimeEventName> = new Set([
  RealtimeEvent.ORDER_TIMER_TICK,
]);

interface Connection {
  socket: WebSocketLike;
  identity: ConnectionIdentity;
  keys: Set<AudienceKey>;
  /** Access token muddati (epoch ms) — o'tgach ulanish yopiladi. */
  authExpiresAtMs: number;
  lastSeenAtMs: number;
}

/** `@fastify/websocket` beradigan soket'ning bizga kerak bo'lgan qismi. */
export interface WebSocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  terminate?(): void;
  on(event: string, listener: (...args: any[]) => void): void;
}

const WS_OPEN = 1;

interface BufferedEvent {
  envelope: RealtimeEnvelope;
  keys: AudienceKey[];
}

export class WebSocketService {
  private readonly connections = new Set<Connection>();
  private readonly buffer: BufferedEvent[] = [];
  private seq = 0;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private isSubscribed = false;

  constructor(
    private readonly logger: FastifyBaseLogger,
    private readonly pubRedis?: Redis,
    private readonly subRedis?: Redis,
  ) {}

  // ═══════════════════════════════════════════════════════════════════
  // HAYOTIY SIKL
  // ═══════════════════════════════════════════════════════════════════

  start(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => this.sweep(), HEARTBEAT_INTERVAL_MS);
    // Bu timer Node process'ni tirik ushlab turmasin.
    this.heartbeatTimer.unref();

    this.setupRedisSub();
  }

  private setupRedisSub(): void {
    if (!this.subRedis || this.isSubscribed) return;

    this.subRedis.subscribe(REDIS_PUBSUB_CHANNEL, (err: unknown) => {
      if (err) {
        this.logger.error({ err }, 'Redis Pub/Sub obunasida xato');
      } else {
        this.isSubscribed = true;
        this.logger.info({ channel: REDIS_PUBSUB_CHANNEL }, 'Redis Pub/Sub WebSocket kanaliga obuna bo\'lindi');
      }
    });

    this.subRedis.on('message', (channel: string, message: string) => {
      if (channel !== REDIS_PUBSUB_CHANNEL) return;
      try {
        const payload = JSON.parse(message) as {
          keys: AudienceKey[];
          type: RealtimeEventName;
          data: unknown;
          replayable?: boolean;
        };
        this.publishLocal({ ...payload, _fromRedis: true });
      } catch (err) {
        this.logger.error({ err }, 'Redis Pub/Sub xabarini o\'qishda xato');
      }
    });
  }

  stop(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    // Deploy paytida clientlar "server ketdi" kodini olsin — ular
    // shu kodda darhol (uzoq backoff'siz) qayta ulanadi.
    for (const conn of this.connections) {
      this.safeClose(conn, RealtimeCloseCode.GOING_AWAY, 'Server restarting');
    }
    this.connections.clear();
  }

  /**
   * Har bir heartbeat siklida: o'lik ulanishlarni tozalash, token
   * muddati o'tganlarini yopish, tiriklariga PING yuborish.
   */
  private sweep(): void {
    const now = Date.now();

    // Nusxa ATAYLAB: sikl ichida `this.connections` dan o'chiriladi.
    // To'plamni iteratsiya paytida o'zgartirish JS'da ruxsat etilgan,
    // lekin kelajakda joriy elementdan boshqasi o'chirilsa, iteratsiya
    // elementlarni sakrab o'tib ketardi va bu jimgina yuz berardi.
    // eslint-disable-next-line unicorn/no-useless-spread
    for (const conn of [...this.connections]) {
      if (conn.socket.readyState !== WS_OPEN) {
        this.connections.delete(conn);
        continue;
      }

      // Token muddati o'tdi — ulanishni ochiq qoldirish, foydalanuvchi
      // bloklangan yoki roli o'zgargan bo'lsa ham uni eshitishda davom
      // etishga imkon berardi. Client yangi token bilan qayta ulanadi.
      if (now >= conn.authExpiresAtMs) {
        this.safeClose(conn, RealtimeCloseCode.UNAUTHORIZED, 'Token expired');
        this.connections.delete(conn);
        continue;
      }

      if (now - conn.lastSeenAtMs > HEARTBEAT_TIMEOUT_MS) {
        this.logger.debug(
          { userId: conn.identity.userId },
          'WS: heartbeat javobi kelmadi, ulanish uzildi',
        );
        this.safeClose(conn, RealtimeCloseCode.HEARTBEAT_TIMEOUT, 'No pong');
        this.connections.delete(conn);
        continue;
      }

      this.sendRaw(conn, { type: RealtimeControl.PING });
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // RO'YXATDAN O'TISH
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Autentifikatsiyadan o'tgan ulanishni ro'yxatga oladi.
   *
   * Tiklash (replay) DARHOL bajarilmaydi: avval `READY` freym'i ketishi
   * kerak, aks holda client hali "ulandim" deb hisoblamagan paytda eski
   * event'lar kelib, ular tashlab yuborilardi. Shuning uchun bu metod
   * nechta event tiklanishini QAYTARADI, jo'natishni esa chaqiruvchi
   * `flushReplay()` orqali `READY` dan keyin boshlaydi.
   *
   * @param resumeFromSeq Client oxirgi ko'rgan `seq`.
   */
  register(params: {
    socket: WebSocketLike;
    identity: ConnectionIdentity;
    /** Access token `exp` (epoch soniya). */
    authExpiresAtSeconds: number;
    resumeFromSeq?: number;
  }): { replayCount: number; seq: number; flushReplay: () => void } {
    const conn: Connection = {
      socket: params.socket,
      identity: params.identity,
      keys: keysForConnection(params.identity),
      authExpiresAtMs: params.authExpiresAtSeconds * 1000,
      lastSeenAtMs: Date.now(),
    };

    this.connections.add(conn);

    params.socket.on('close', () => this.connections.delete(conn));
    params.socket.on('error', (err: unknown) => {
      this.logger.error({ err, userId: conn.identity.userId }, 'WS ulanish xatosi');
      this.connections.delete(conn);
    });

    this.logger.info(
      {
        userId: conn.identity.userId,
        role: conn.identity.role,
        keys: [...conn.keys],
        total: this.connections.size,
      },
      'WS ulanish ro\'yxatdan o\'tdi',
    );

    const pending =
      params.resumeFromSeq === undefined ? [] : this.pendingFor(conn, params.resumeFromSeq);

    return {
      replayCount: pending.length,
      seq: this.seq,
      flushReplay: () => {
        for (const envelope of pending) this.sendRaw(conn, envelope);

        if (pending.length > 0) {
          this.logger.info(
            { userId: conn.identity.userId, count: pending.length },
            'WS: o\'tkazib yuborilgan event\'lar tiklandi',
          );
        }
      },
    };
  }

  /** Client PONG yubordi — ulanish tirik. */
  markAlive(socket: WebSocketLike): void {
    for (const conn of this.connections) {
      if (conn.socket === socket) {
        conn.lastSeenAtMs = Date.now();
        return;
      }
    }
  }

  /**
   * Uzilish davomida o'tkazib yuborilgan event'larni tanlaydi.
   *
   * Filtr `conn.keys` bo'yicha — ya'ni tiklash paytida ham foydalanuvchi
   * faqat o'ziga tegishlisini oladi, buferning qolgan qismi ko'rinmaydi.
   * Bu muhim: bufer BARCHA foydalanuvchilar event'larini saqlaydi.
   */
  private pendingFor(conn: Connection, fromSeq: number): RealtimeEnvelope[] {
    return this.buffer
      .filter(
        (item) =>
          item.envelope.seq > fromSeq && item.keys.some((key) => conn.keys.has(key)),
      )
      .map((item) => item.envelope);
  }

  // ═══════════════════════════════════════════════════════════════════
  // CHIQARISH
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Event'ni berilgan auditoriyalarga yuboradi — YAGONA chiqish nuqtasi.
   *
   * @returns Nechta ulanishga yetkazildi (0 — hamma oflayn, bu normal).
   */
  publish(params: {
    keys: AudienceKey[];
    type: RealtimeEventName;
    data: unknown;
    replayable?: boolean;
    _fromRedis?: boolean;
  }): number {
    const delivered = this.publishLocal(params);

    if (this.pubRedis && !params._fromRedis) {
      try {
        void this.pubRedis.publish(
          REDIS_PUBSUB_CHANNEL,
          JSON.stringify({
            keys: params.keys,
            type: params.type,
            data: params.data,
            replayable: params.replayable,
          }),
        );
      } catch (err) {
        this.logger.error({ err }, 'Redis Pub/Sub ga yuborishda xato');
      }
    }

    return delivered;
  }

  private publishLocal(params: {
    keys: AudienceKey[];
    type: RealtimeEventName;
    data: unknown;
    replayable?: boolean;
    _fromRedis?: boolean;
  }): number {
    if (params.keys.length === 0) return 0;

    this.seq += 1;

    const envelope: RealtimeEnvelope = {
      seq: this.seq,
      type: params.type,
      ts: new Date().toISOString(),
      data: params.data,
    };

    const replayable = params.replayable ?? !EPHEMERAL_EVENTS.has(params.type);

    if (replayable) {
      this.buffer.push({ envelope, keys: params.keys });
      if (this.buffer.length > REPLAY_BUFFER_SIZE) {
        this.buffer.splice(0, this.buffer.length - REPLAY_BUFFER_SIZE);
      }
    }

    const targetKeys = new Set(params.keys);
    let delivered = 0;

    for (const conn of this.connections) {
      let matches = false;
      for (const key of targetKeys) {
        if (conn.keys.has(key)) {
          matches = true;
          break;
        }
      }
      if (!matches) continue;

      if (this.sendRaw(conn, envelope)) delivered += 1;
    }

    this.logger.debug(
      { type: params.type, seq: envelope.seq, keys: params.keys, delivered },
      'WS event chiqarildi',
    );

    return delivered;
  }

  /** Testlar va diagnostika uchun. */
  get connectionCount(): number {
    return this.connections.size;
  }

  // ═══════════════════════════════════════════════════════════════════
  // QUYI DARAJA
  // ═══════════════════════════════════════════════════════════════════

  private sendRaw(conn: Connection, frame: unknown): boolean {
    if (conn.socket.readyState !== WS_OPEN) return false;

    try {
      conn.socket.send(JSON.stringify(frame));
      return true;
    } catch (err) {
      // Bitta soket xatosi qolgan qabul qiluvchilarni to'xtatmasligi kerak.
      this.logger.error({ err, userId: conn.identity.userId }, 'WS xabar yuborilmadi');
      this.connections.delete(conn);
      return false;
    }
  }

  private safeClose(conn: Connection, code: number, reason: string): void {
    try {
      conn.socket.close(code, reason);
    } catch {
      conn.socket.terminate?.();
    }
  }
}
