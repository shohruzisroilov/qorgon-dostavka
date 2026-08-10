import { Prisma } from '@prisma/client';
import { OrderStatus, RoleName, type AuthContext, type OrderDto } from '@qorgon/types';
import type { OrderSnapshot } from '../websocket/realtime.publisher';

/**
 * Buyurtmani tashqi ko'rinishlarga aylantirish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu yerda IKKI XIL aylantirish bor va ular ATAYLAB har xil:
 *
 *  `toDto`      — HTTP javobi uchun. `auth` ga qarab mijoz kontaktini
 *                 yashiradi, chunki javob SO'RAGAN odamga ketadi.
 *
 *  `toSnapshot` — real-time event uchun. Hech narsani yashirmaydi,
 *                 chunki event bir nechta TURLI qabul qiluvchiga
 *                 boradi va har biri uchun proyeksiya keyinroq,
 *                 `RealtimePublisher` da qilinadi.
 *
 *  Ularni chalkashtirish xavfli: `toDto` natijasini event sifatida
 *  yuborish — aynan oldin tuzatilgan xato edi (amalni bajargan
 *  odamning huquqlari begona qabul qiluvchiga tatbiq etilardi).
 * ══════════════════════════════════════════════════════════════════════
 */

export const ORDER_INCLUDE = {
  store: { select: { id: true, name: true, phoneNumber: true } },
  courier: { select: { id: true, fullName: true, phoneNumber: true } },
  customer: { select: { id: true, firstName: true, lastName: true, phoneNumber: true } },
  review: { select: { rating: true, comment: true, createdAt: true } },
  statusHistory: {
    orderBy: { createdAt: 'asc' },
    select: { id: true, fromStatus: true, toStatus: true, note: true, createdAt: true },
  },
} satisfies Prisma.OrderInclude;

export type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/**
 * HTTP javobi uchun DTO.
 *
 * @param auth Berilmasa — mijoz kontakti YASHIRILADI. Bu xavfsiz
 *             sukut: `auth` ni uzatishni unutish ma'lumot sizishiga
 *             emas, kam ma'lumot ko'rsatishga olib keladi.
 */
export function toOrderDto(order: OrderWithRelations, auth?: AuthContext): OrderDto {
  let customerName: string | null = null;
  let customerPhone: string | null = null;
  let storePhone: string | null = order.store.phoneNumber;
  let courierPhone: string | null = order.courier?.phoneNumber ?? null;

  if (auth) {
    const role = auth.activeRole.role;
    const isStoreOwner =
      role === RoleName.STORE_OWNER && order.storeId === auth.activeRole.storeId;
    const isCourier = role === RoleName.COURIER && order.courierId === auth.activeRole.courierId;
    const isSuperAdmin =
      role === RoleName.SUPER_ADMIN && order.neighborhoodId === auth.activeRole.neighborhoodId;
    const isAdmin = role === RoleName.ADMIN;
    const isCustomer = role === RoleName.CUSTOMER && order.customerId === auth.userId;

    if (isStoreOwner || isCourier || isSuperAdmin || isAdmin || isCustomer) {
      customerName = [order.customer.firstName, order.customer.lastName]
        .filter(Boolean)
        .join(' ');
      customerPhone = order.customer.phoneNumber;
    }

    // Mijoz do'kon va kuryer telefonini FAQAT faol yetkazish jarayonida ko'radi.
    // Buyurtma hali javob kutayotganda, yoki buyurtma yakunlangandan/bekor qilingandan so'ng (tarixda)
    // telefon raqamlar mijozga ko'rinmaydi (tizimdan tashqari kelishuvlarning oldini olish uchun).
    if (isCustomer) {
      const stillWaiting =
        order.status === OrderStatus.NEW || order.status === OrderStatus.WAITING_FOR_STORE;
      const isTerminal =
        order.status === OrderStatus.COMPLETED || order.status === OrderStatus.CANCELLED;

      if (stillWaiting || isTerminal) {
        storePhone = null;
      }
      if (isTerminal) {
        courierPhone = null;
      }
    }
  }

  const cancelEntry = (order as any).statusHistory
    ? [...((order as any).statusHistory)].reverse().find((h: any) => h.toStatus === OrderStatus.CANCELLED)
    : null;
  const cancelReason = cancelEntry?.note ?? null;

  const review = (order as any).review
    ? {
        rating: (order as any).review.rating,
        comment: (order as any).review.comment ?? null,
        createdAt: (order as any).review.createdAt.toISOString(),
      }
    : null;

  return {
    id: order.id,
    orderCode: order.orderCode,
    status: order.status as OrderStatus,
    storeId: order.storeId,
    storeName: order.store.name,
    storePhone,
    courierId: order.courier?.id ?? null,
    courierName: order.courier?.fullName ?? null,
    courierPhone,
    customerName,
    customerPhone,
    neighborhoodId: order.neighborhoodId,
    // Decimal → string: JS number pul aniqligini buzadi.
    subtotalAmount: order.subtotalAmount.toString(),
    deliveryFee: order.deliveryFee.toString(),
    totalAmount: order.totalAmount.toString(),
    deliveryAddress: order.deliveryAddress,
    customerNote: order.customerNote,
    createdAt: order.createdAt.toISOString(),
    expiresAt: order.expiresAt?.toISOString() ?? null,
    confirmedAt: order.confirmedAt?.toISOString() ?? null,
    pickedUpAt: order.pickedUpAt?.toISOString() ?? null,
    completedAt: order.completedAt?.toISOString() ?? null,
    cancelledAt: order.cancelledAt?.toISOString() ?? null,
    cancelReason,
    courierSearchFailedAt: order.courierSearchFailedAt?.toISOString() ?? null,
    review,
  };
}

/**
 * Real-time event uchun to'liq holat.
 *
 * `toOrderDto` dan farqi: bu yerda hech narsa yashirilmaydi. Kim
 * nimani ko'rishini `RealtimePublisher` qabul qiluvchiga qarab hal
 * qiladi.
 */
export function toOrderSnapshot(order: OrderWithRelations): OrderSnapshot {
  return {
    id: order.id,
    orderCode: order.orderCode,
    status: order.status as OrderStatus,
    storeId: order.storeId,
    storeName: order.store.name,
    courierId: order.courier?.id ?? null,
    courierName: order.courier?.fullName ?? null,
    customerId: order.customerId,
    customerName:
      [order.customer.firstName, order.customer.lastName].filter(Boolean).join(' ') || null,
    customerPhone: order.customer.phoneNumber,
    neighborhoodId: order.neighborhoodId,
    totalAmount: order.totalAmount.toString(),
    deliveryAddress: order.deliveryAddress,
    expiresAt: order.expiresAt,
    updatedAt: new Date(),
  };
}
