import {
  OrderStatus,
  RealtimeEvent,
  RoleName,
  type BalanceChangedPayload,
  type OrderEventPayload,
  type OrderStatusChangedPayload,
  type OrderTimerPayload,
} from '@qorgon/types';
import { Audience, type AudienceKey } from './audience';
import type { WebSocketService } from './websocket.service';

/**
 * Domen hodisalarini real-time event'larga aylantiradi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  NEGA PROYEKSIYA HAR BIR QABUL QILUVCHI UCHUN ALOHIDA
 *
 *  Ilgari event payload'i AMALNI BAJARGAN odamning huquqlari bo'yicha
 *  tuzilib, keyin BOSHQA odamga yuborilardi
 *  (`toDto(order, auth)` → `sendToCourier(...)`). Bu ikki tomonlama xato:
 *
 *    - ortiqcha ochish: do'konchi kuryer biriktirganda payload do'konchi
 *      huquqi bilan tuzilar edi — natijada mijozning telefoni kuryer
 *      buyurtmani QABUL QILISHIDAN OLDIN unga yetib borardi;
 *    - kam ko'rsatish: server tomonidagi event'larda (`auth` yo'q)
 *      mijozning o'z ismi ham `null` bo'lib ketardi.
 *
 *  Endi payload QABUL QILUVCHI kim ekaniga qarab tuziladi va har bir
 *  auditoriyaga alohida `publish` qilinadi.
 * ══════════════════════════════════════════════════════════════════════
 */

/** Event chiqarish uchun kerakli buyurtma ma'lumoti (DTO emas — xom holat). */
export interface OrderSnapshot {
  id: string;
  orderCode: string;
  status: OrderStatus;
  storeId: string;
  storeName: string;
  courierId: string | null;
  courierName: string | null;
  customerId: string;
  customerName: string | null;
  customerPhone: string | null;
  neighborhoodId: string;
  totalAmount: string;
  deliveryAddress: string | null;
  expiresAt: Date | null;
  updatedAt: Date;
}

/** Qabul qiluvchi turi — proyeksiya shunga qarab qilinadi. */
type Viewer =
  | { kind: 'CUSTOMER' }
  | { kind: 'STORE' }
  | { kind: 'COURIER' }
  | { kind: 'ADMIN' };

/**
 * Kuryer mijozning shaxsiy ma'lumotini QACHON ko'radi.
 *
 * Biriktirilgan, lekin hali qabul qilmagan kuryer — hali mas'ul emas.
 * U buyurtmani rad etishi mumkin, shundan keyin ham mijoz telefoni
 * unda qolib ketmasligi kerak. Shuning uchun chegara — qabul qilish.
 */
function courierMaySeeCustomerContact(status: OrderStatus): boolean {
  return status === OrderStatus.IN_PROGRESS || status === OrderStatus.COMPLETED;
}

export class RealtimePublisher {
  constructor(private readonly ws: WebSocketService) {}

  // ═══════════════════════════════════════════════════════════════════
  // PROYEKSIYA
  // ═══════════════════════════════════════════════════════════════════

  private project(order: OrderSnapshot, viewer: Viewer): OrderEventPayload {
    const canSeeCustomer =
      viewer.kind === 'CUSTOMER' ||
      viewer.kind === 'STORE' ||
      viewer.kind === 'ADMIN' ||
      (viewer.kind === 'COURIER' && courierMaySeeCustomerContact(order.status));

    return {
      orderId: order.id,
      orderCode: order.orderCode,
      status: order.status,
      storeId: order.storeId,
      storeName: order.storeName,
      courierId: order.courierId,
      // Mijoz kuryer ismini faqat u biriktirilgandan keyin ko'radi —
      // undan oldin bu maydon baribir bo'sh bo'ladi.
      courierName: order.courierName,
      totalAmount: order.totalAmount,
      customerName: canSeeCustomer ? order.customerName : null,
      customerPhone: canSeeCustomer ? order.customerPhone : null,
      // Manzil — yetkazish uchun zarur, lekin biriktirilgan-yu hali
      // qabul qilmagan kuryerga berilmaydi.
      deliveryAddress: canSeeCustomer ? order.deliveryAddress : null,
      updatedAt: order.updatedAt.toISOString(),
    };
  }

  /**
   * Buyurtma ishtirokchilari, proyeksiya bo'yicha GURUHLANGAN holda.
   *
   * Bir xil payload ko'radigan auditoriyalar (mahalla super-admini va
   * global admin) bitta guruhga birlashtiriladi — aks holda har bir
   * status o'zgarishi buferga bir nechta bir xil nusxa yozib, qayta
   * ulanishda tiklanadigan tarixni behuda qisqartirardi.
   */
  private participants(order: OrderSnapshot): Array<{ keys: AudienceKey[]; viewer: Viewer }> {
    const groups: Array<{ keys: AudienceKey[]; viewer: Viewer }> = [
      {
        keys: [Audience.user(order.customerId, RoleName.CUSTOMER)],
        viewer: { kind: 'CUSTOMER' },
      },
      { keys: [Audience.store(order.storeId)], viewer: { kind: 'STORE' } },
      {
        keys: [Audience.neighborhood(order.neighborhoodId), Audience.admins()],
        viewer: { kind: 'ADMIN' },
      },
    ];

    if (order.courierId) {
      groups.push({ keys: [Audience.courier(order.courierId)], viewer: { kind: 'COURIER' } });
    }

    return groups;
  }

  /** Bitta event'ni har bir ishtirokchiga o'z proyeksiyasi bilan yuboradi. */
  private fanOut(
    type: (typeof RealtimeEvent)[keyof typeof RealtimeEvent],
    order: OrderSnapshot,
    extra?: Record<string, unknown>,
  ): void {
    for (const { keys, viewer } of this.participants(order)) {
      this.ws.publish({
        keys,
        type,
        data: { ...this.project(order, viewer), ...extra },
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // 1–2. BUYURTMA YARATILDI
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Mijoz buyurtma yaratdi.
   *
   * Ikki xil event chiqadi, chunki qabul qiluvchilarning ishi ham
   * boshqacha: mijoz uchun bu "so'rovingiz yuborildi", do'kon uchun esa
   * "javob bering, taymer ketyapti" degani.
   */
  orderCreated(order: OrderSnapshot): void {
    this.ws.publish({
      keys: [Audience.user(order.customerId, RoleName.CUSTOMER)],
      type: RealtimeEvent.ORDER_CREATED,
      data: this.project(order, { kind: 'CUSTOMER' }),
    });

    this.ws.publish({
      keys: [Audience.store(order.storeId)],
      type: RealtimeEvent.STORE_ORDER_RECEIVED,
      data: {
        ...this.project(order, { kind: 'STORE' }),
        expiresAt: order.expiresAt?.toISOString() ?? null,
      },
    });

    this.ws.publish({
      keys: [Audience.neighborhood(order.neighborhoodId), Audience.admins()],
      type: RealtimeEvent.ORDER_CREATED,
      data: this.project(order, { kind: 'ADMIN' }),
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // 3. DO'KON QAROR QILDI
  // ═══════════════════════════════════════════════════════════════════

  storeAccepted(order: OrderSnapshot): void {
    this.fanOut(RealtimeEvent.STORE_ORDER_ACCEPTED, order);
  }

  storeRejected(order: OrderSnapshot, reason: string): void {
    this.fanOut(RealtimeEvent.STORE_ORDER_REJECTED, order, { reason });
  }

  // ═══════════════════════════════════════════════════════════════════
  // 4–6. KURYER OQIMI
  // ═══════════════════════════════════════════════════════════════════

  courierAssigned(order: OrderSnapshot): void {
    this.fanOut(RealtimeEvent.COURIER_ORDER_ASSIGNED, order);
  }

  courierAccepted(order: OrderSnapshot): void {
    this.fanOut(RealtimeEvent.COURIER_ORDER_ACCEPTED, order);
  }

  /**
   * Kuryer rad etdi.
   *
   * `rejectedCourierId` alohida beriladi: rad etishdan keyin
   * `order.courierId` allaqachon `null`, lekin xabar ayni o'sha kuryerga
   * ham yetib borishi kerak (uning ro'yxatidan buyurtma yo'qolsin).
   */
  courierRejected(order: OrderSnapshot, rejectedCourierId: string): void {
    this.fanOut(RealtimeEvent.COURIER_ORDER_REJECTED, order);

    this.ws.publish({
      keys: [Audience.courier(rejectedCourierId)],
      type: RealtimeEvent.COURIER_ORDER_REJECTED,
      data: this.project(order, { kind: 'COURIER' }),
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // 7. STATUS O'ZGARDI
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Umumiy status o'zgarishi.
   *
   * Yuqoridagi maxsus event'lar bilan BIRGA chiqariladi: client ularning
   * birortasini bilmasa ham, `ORDER_STATUS_CHANGED` ni tinglab holatni
   * to'g'ri ushlab tura oladi.
   */
  statusChanged(params: {
    order: OrderSnapshot;
    fromStatus: OrderStatus | null;
    reason?: string | null;
  }): void {
    for (const { keys, viewer } of this.participants(params.order)) {
      const payload: OrderStatusChangedPayload = {
        ...this.project(params.order, viewer),
        fromStatus: params.fromStatus,
        reason: params.reason ?? null,
      };

      this.ws.publish({
        keys,
        type: RealtimeEvent.ORDER_STATUS_CHANGED,
        data: payload,
      });
    }

    this.notifyCourierPoolIfNeeded(params.order, params.fromStatus);
  }

  /**
   * Taklif COURIER_SEARCHING holatiga KIRGAN yoki undan CHIQQAN bo'lsa,
   * mahalladagi barcha kuryerlarga "ro'yxatni yangila" signalini yuboradi.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  Nega kerak
   *
   *  Taklif hovuzi (COURIER_SEARCHING) buyurtmasi bir vaqtda bir necha
   *  kuryerga ko'rinadi. Bittasi qabul qilsa, buyurtma `courierId`si o'sha
   *  kuryerga o'rnatiladi va u endi qolganlarning shaxsiy kanaliga
   *  tegishli emas — natijada qolgan kuryerlarning ochiq ilovasida taklif
   *  OSILIB QOLARDI. Bu signal ularni `list` ni qayta yuklashga undaydi;
   *  buyurtma endi SEARCHING emasligi uchun ro'yxatdan yo'qoladi.
   *
   *  Maxfiylik: payload'da faqat `neighborhoodId` — buyurtma tafsiloti
   *  yo'q. Har bir kuryer o'ziga tegishli ma'lumotni `list` orqali,
   *  to'g'ri qamrov bilan oladi.
   * ══════════════════════════════════════════════════════════════════════
   */
  private notifyCourierPoolIfNeeded(
    order: OrderSnapshot,
    fromStatus: OrderStatus | null,
  ): void {
    const involvesPool =
      order.status === OrderStatus.COURIER_SEARCHING ||
      fromStatus === OrderStatus.COURIER_SEARCHING;

    if (!involvesPool) return;

    this.ws.publish({
      keys: [Audience.courierPool(order.neighborhoodId)],
      type: RealtimeEvent.COURIER_POOL_CHANGED,
      data: { neighborhoodId: order.neighborhoodId },
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // 8. TAYMER
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Tasdiqlash taymeri yangilandi.
   *
   * Faqat mijoz va do'kon oladi — taymer aynan shu ikkisiga tegishli
   * (do'kon javob berishi kerak, mijoz kutmoqda). Adminlarga har 10
   * soniyada barcha buyurtmalar bo'yicha tick yuborish ma'nosiz shovqin.
   */
  timerTick(order: Pick<OrderSnapshot, 'id' | 'orderCode' | 'storeId' | 'customerId'> & {
    expiresAt: Date | null;
    remainingSeconds: number;
  }): void {
    const payload: OrderTimerPayload = {
      orderId: order.id,
      orderCode: order.orderCode,
      expiresAt: order.expiresAt?.toISOString() ?? null,
      remainingSeconds: Math.max(0, order.remainingSeconds),
    };

    this.ws.publish({
      keys: [
        Audience.user(order.customerId, RoleName.CUSTOMER),
        Audience.store(order.storeId),
      ],
      type: RealtimeEvent.ORDER_TIMER_TICK,
      data: payload,
    });
  }

  timerExpired(params: {
    orderId: string;
    orderCode: string;
    customerId: string;
    storeId: string;
    neighborhoodId: string;
  }): void {
    const payload: OrderTimerPayload = {
      orderId: params.orderId,
      orderCode: params.orderCode,
      expiresAt: null,
      remainingSeconds: 0,
    };

    this.ws.publish({
      keys: [
        Audience.user(params.customerId, RoleName.CUSTOMER),
        Audience.store(params.storeId),
        Audience.neighborhood(params.neighborhoodId),
        Audience.admins(),
      ],
      type: RealtimeEvent.ORDER_TIMER_EXPIRED,
      data: payload,
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // 9. BALANS
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Balans o'zgardi.
   *
   * Faqat EGASIGA va adminlarga boradi. Do'kon boshqa do'konning
   * balansini, kuryer boshqa kuryernikini hech qachon ko'rmaydi.
   */
  balanceChanged(payload: BalanceChangedPayload): void {
    const keys: AudienceKey[] = [Audience.admins()];

    if (payload.storeId) keys.push(Audience.store(payload.storeId));
    if (payload.courierId) keys.push(Audience.courier(payload.courierId));

    this.ws.publish({
      keys,
      type: RealtimeEvent.BALANCE_CHANGED,
      data: payload,
    });
  }
}
