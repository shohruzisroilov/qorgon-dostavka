/**
 * Real-time (WebSocket) shartnomasi — server va mini-app uchun YAGONA manba.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida paketda:
 *
 *  Event nomi server va client'da alohida-alohida string sifatida
 *  yozilsa, birini o'zgartirib ikkinchisini unutish juda oson — va bu
 *  xato faqat ishlab chiqarishda, jonli buyurtma paytida ko'rinadi
 *  (typecheck buni ushlamaydi, chunki ikkalasi ham shunchaki `string`).
 *
 *  Shu yerda bitta joyda turgani uchun nomni o'zgartirsangiz, ishlatilgan
 *  BARCHA joy darhol typecheck'da qizaradi.
 * ══════════════════════════════════════════════════════════════════════
 */

import type { OrderStatus } from './customer';

// ═══════════════════════════════════════════════════════════════════
// EVENT NOMLARI
// ═══════════════════════════════════════════════════════════════════

/** Domen event'lari — server → client. */
export const RealtimeEvent = {
  /** 1. Mijoz buyurtma yaratdi. */
  ORDER_CREATED: 'ORDER_CREATED',
  /** 2. Do'konga yangi buyurtma tushdi (tasdiqlash kutilmoqda). */
  STORE_ORDER_RECEIVED: 'STORE_ORDER_RECEIVED',
  /** 3. Do'kon buyurtmani qabul qildi va narxni belgiladi. */
  STORE_ORDER_ACCEPTED: 'STORE_ORDER_ACCEPTED',
  /** Do'kon buyurtmani rad etdi. */
  STORE_ORDER_REJECTED: 'STORE_ORDER_REJECTED',
  /** 4. Kuryerga buyurtma biriktirildi. */
  COURIER_ORDER_ASSIGNED: 'COURIER_ORDER_ASSIGNED',
  /** 5. Kuryer biriktiruvni qabul qildi. */
  COURIER_ORDER_ACCEPTED: 'COURIER_ORDER_ACCEPTED',
  /** 6. Kuryer biriktiruvni rad etdi — buyurtma yana bo'sh. */
  COURIER_ORDER_REJECTED: 'COURIER_ORDER_REJECTED',
  /**
   * Mahalladagi kuryer takliflar ro'yxati o'zgardi — bittasi qabul qildi,
   * yangisi paydo bo'ldi yoki muddati tugadi. Mahalladagi BARCHA kuryerlar
   * ro'yxatini qayta yuklashi kerak: aks holda bittasi olgan taklif
   * qolganlarida osilib qolardi. Payload'da maxfiy ma'lumot yo'q — bu
   * shunchaki "ro'yxatni yangila" signali (mijoz kontakti `list` orqali,
   * to'g'ri qamrov bilan keladi).
   */
  COURIER_POOL_CHANGED: 'COURIER_POOL_CHANGED',
  /** 7. Har qanday status o'zgarishi (yuqoridagilarni ham qamrab oladi). */
  ORDER_STATUS_CHANGED: 'ORDER_STATUS_CHANGED',
  /** 8. Tasdiqlash taymeri yangilandi (qolgan vaqt). */
  ORDER_TIMER_TICK: 'ORDER_TIMER_TICK',
  /** Taymer tugadi — buyurtma avtomatik bekor qilindi. */
  ORDER_TIMER_EXPIRED: 'ORDER_TIMER_EXPIRED',
  /** 9. Balans o'zgardi (to'ldirish, komissiya, admin tuzatishi). */
  BALANCE_CHANGED: 'BALANCE_CHANGED',
} as const;

export type RealtimeEventName = (typeof RealtimeEvent)[keyof typeof RealtimeEvent];

/** Boshqaruv (control) freym'lari — domen event'i emas, protokol qismi. */
export const RealtimeControl = {
  /** client → server: ulanishdan keyingi birinchi xabar, autentifikatsiya. */
  AUTH: 'AUTH',
  /** server → client: auth muvaffaqiyatli, oqim boshlandi. */
  READY: 'READY',
  /** server → client: heartbeat so'rovi. */
  PING: 'PING',
  /** client → server: heartbeat javobi. */
  PONG: 'PONG',
  /** server → client: protokol/auth xatosi (ulanish yopilishidan oldin). */
  ERROR: 'ERROR',
} as const;

export type RealtimeControlName = (typeof RealtimeControl)[keyof typeof RealtimeControl];

// ═══════════════════════════════════════════════════════════════════
// KONVERT (envelope)
// ═══════════════════════════════════════════════════════════════════

/**
 * Har bir domen event'i shu konvertda keladi.
 *
 * `seq` — monoton o'suvchi raqam. Client uzilib qayta ulanganda oxirgi
 * ko'rgan `seq` ni yuboradi va server o'tkazib yuborilgan event'larni
 * qayta jo'natadi (§reconnection). Busiz mijoz "kuryer keldi" xabarini
 * lift ichida internet uzilgani uchun butunlay boy berardi.
 */
export interface RealtimeEnvelope<T = unknown> {
  seq: number;
  type: RealtimeEventName;
  /** ISO-8601, server vaqti. */
  ts: string;
  data: T;
}

export interface RealtimeReadyFrame {
  type: typeof RealtimeControl.READY;
  /** Server hozirgi eng oxirgi `seq` — client shundan davom etadi. */
  seq: number;
  /** Qayta ulanishda o'tkazib yuborilgan nechta event tiklandi. */
  replayed: number;
  /** Heartbeat oralig'i (ms) — client shunga qarab timeout qo'yadi. */
  heartbeatIntervalMs: number;
}

export interface RealtimeErrorFrame {
  type: typeof RealtimeControl.ERROR;
  code: string;
  message: string;
}

// ═══════════════════════════════════════════════════════════════════
// EVENT PAYLOAD'LARI
// ═══════════════════════════════════════════════════════════════════

/**
 * Buyurtma event'larining umumiy o'zagi.
 *
 * DIQQAT: bu yerda mijozning ismi/telefoni YO'Q. Ular qabul qiluvchiga
 * qarab `OrderDto` ichida alohida proyeksiya qilinadi
 * (`RealtimePublisher`), chunki kuryer buyurtmani QABUL QILGUNIGA qadar
 * mijoz telefonini ko'rmasligi kerak.
 */
export interface OrderEventPayload {
  orderId: string;
  orderCode: string;
  status: OrderStatus;
  storeId: string;
  storeName: string;
  courierId: string | null;
  courierName: string | null;
  totalAmount: string;
  /** Faqat ko'rish huquqi bor qabul qiluvchida to'ldiriladi. */
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  updatedAt: string;
}

export interface OrderStatusChangedPayload extends OrderEventPayload {
  fromStatus: OrderStatus | null;
  reason: string | null;
}

/**
 * Kuryer takliflar ro'yxati o'zgardi signali (`COURIER_POOL_CHANGED`).
 *
 * Ataylab minimal: buyurtma ma'lumoti YO'Q. Client bu signalni olib
 * ro'yxatni qayta yuklaydi — barcha filtr/proyeksiya `list` da qo'llanadi.
 */
export interface CourierPoolChangedPayload {
  neighborhoodId: string;
}

export interface OrderTimerPayload {
  orderId: string;
  orderCode: string;
  /** Taymer tugash vaqti (ISO). `null` — taymer to'xtatilgan. */
  expiresAt: string | null;
  /** Qolgan soniya. 0 — muddat tugadi. */
  remainingSeconds: number;
}

export const BalanceChangeReason = {
  TOP_UP: 'TOP_UP',
  COMMISSION: 'COMMISSION',
  ADMIN_ADJUSTMENT: 'ADMIN_ADJUSTMENT',
} as const;

export type BalanceChangeReasonName =
  (typeof BalanceChangeReason)[keyof typeof BalanceChangeReason];

export interface BalanceChangedPayload {
  balanceId: string;
  /** Balans egasi — do'kon yoki kuryer. */
  storeId: string | null;
  courierId: string | null;
  /** O'zgarish miqdori, ishorali (Decimal → string). */
  delta: string;
  amount: string;
  currency: string;
  reason: BalanceChangeReasonName;
  /** Balans minimal chegaradan yuqorimi — pastda bo'lsa yangi buyurtma kelmaydi. */
  isSufficient: boolean;
  occurredAt: string;
}

// ═══════════════════════════════════════════════════════════════════
// YOPILISH KODLARI
// ═══════════════════════════════════════════════════════════════════

/**
 * WebSocket close kodlari (4000–4999 — ilova uchun ajratilgan diapazon).
 *
 * Client qayta ulanish qarorini SHU kodga qarab qabul qiladi:
 * `RETRYABLE` bo'lsa backoff bilan qayta uriniladi, aks holda
 * foydalanuvchi qayta login qilishi kerak.
 */
export const RealtimeCloseCode = {
  /** Token yo'q, yaroqsiz yoki muddati o'tgan → yangi token bilan qayta ulanish. */
  UNAUTHORIZED: 4001,
  /** Auth freym'i belgilangan vaqtda kelmadi. */
  AUTH_TIMEOUT: 4002,
  /** Foydalanuvchi bloklangan → qayta urinmaslik. */
  FORBIDDEN: 4003,
  /** Sessiya bekor qilindi (parol/rol o'zgardi, `tokenVersion` farqi). */
  SESSION_REVOKED: 4004,
  /** Heartbeat javobi kelmadi — ulanish o'lik deb topildi. */
  HEARTBEAT_TIMEOUT: 4005,
  /** Protokol buzilishi (noto'g'ri JSON, kutilmagan freym). */
  PROTOCOL_ERROR: 4006,
  /** Server o'chmoqda (deploy) → tez qayta ulanish. */
  GOING_AWAY: 4007,
} as const;

export type RealtimeCloseCodeValue =
  (typeof RealtimeCloseCode)[keyof typeof RealtimeCloseCode];

/** Bu kodlarda client qayta ulanmaydi — foydalanuvchi aralashuvi kerak. */
export const NON_RETRYABLE_CLOSE_CODES: readonly RealtimeCloseCodeValue[] = [
  RealtimeCloseCode.FORBIDDEN,
];
