export interface NeighborhoodDto {
  id: string;
  name: string;
  region: string | null;
  isActive: boolean;
}

export const StoreStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;

export type StoreStatus = (typeof StoreStatus)[keyof typeof StoreStatus];

export interface StoreListItemDto {
  id: string;
  name: string;
  category: string | null;
  status: StoreStatus;
  /** Mijoz do'kon bilan bog'lanishi uchun. */
  phoneNumber: string | null;
  address: string | null;
  neighborhoodId: string;
  /**
   * Do'konchi ishni boshlaganmi. Mijoz ro'yxatida yopiq do'kon ham
   * ko'rinadi (faqat tanlab bo'lmaydi) — shuning uchun bu maydon
   * har doim keladi.
   */
  isOpen: boolean;
  /** Admin yuklagan rasm — nisbiy yo'l (`/uploads/stores/<uuid>.jpg`) yoki `null`. */
  imageUrl: string | null;
  /**
   * Balans (so'm). FAQAT admin/super-admin ro'yxatida to'ldiriladi —
   * mijoz do'kon ro'yxatida bu maydon bo'lmaydi (balans sir).
   */
  balance?: number | null;
  /**
   * Shu do'kon uchun alohida kelishilgan komissiya (so'm, satr sifatida
   * — Decimal aniqligi saqlansin). `null` — mahalla tarifi ishlaydi.
   *
   * `balance` kabi FAQAT admin/super-admin ko'radi: mijoz uchun bu
   * ma'lumot ham keraksiz, ham maxfiy (do'konlar tarifi bir xil emas).
   */
  commissionAmount?: string | null;
}

export interface StoreDetailDto extends StoreListItemDto {
  neighborhoodName: string;
  createdAt: string;
}

/**
 * Profil to'liqligi — Mini App onboarding kerakmi yoki yo'qligini
 * shu bo'yicha hal qiladi (client'da localStorage flag ISHLATILMAYDI).
 */
export interface MyProfileDto {
  id: string;
  /** Saytdan kiradigan adminda Telegram hisobi bo'lmasligi mumkin. */
  telegramId: string | null;
  firstName: string;
  lastName: string | null;
  telegramUsername: string | null;
  phoneNumber: string | null;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  /** `false` bo'lsa — Mini App onboarding ekranini ko'rsatadi. */
  isProfileComplete: boolean;
  createdAt: string;
}

// ── Orders ──────────────────────────────────────────────────────────

export const OrderStatus = {
  NEW: 'NEW',
  WAITING_FOR_STORE: 'WAITING_FOR_STORE',
  STORE_ACCEPTED: 'STORE_ACCEPTED',
  COURIER_SEARCHING: 'COURIER_SEARCHING',
  COURIER_ASSIGNED: 'COURIER_ASSIGNED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;

export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

/** Buyurtma hali "tirik" — client tez-tez yangilab turishi kerak. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.NEW,
  OrderStatus.WAITING_FOR_STORE,
  OrderStatus.STORE_ACCEPTED,
  OrderStatus.COURIER_SEARCHING,
  OrderStatus.COURIER_ASSIGNED,
  OrderStatus.IN_PROGRESS,
];

/** Buyurtma yakunlangan — o'zgarmaydi. */
export const TERMINAL_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.COMPLETED,
  OrderStatus.CANCELLED,
];

/**
 * Bitta kuryer bir vaqtda nechta faol buyurtma ola oladi.
 *
 * MVP: bitta. Kuryer ikkinchisini olmasidan avval joriysini
 * yakunlashi shart — aks holda birinchi buyurtma kechikadi va
 * mijoz kuttiriladi. Bu qoida ikki joyda amal qiladi:
 *   1. Do'kon kuryer biriktirganda (`assertAssignable`)
 *   2. Kuryer taklifni o'zi qabul qilganda (`acceptCourierAssignment`,
 *      tranzaksiya ichida — poyga xavfsiz)
 */
export const MAX_CONCURRENT_ORDERS = 1;

export interface OrderReviewDto {
  rating: number;
  comment: string | null;
  createdAt: string;
}

export interface OrderDto {
  id: string;
  /** 6 xonali, mijozga ko'rsatiladi. */
  orderCode: string;
  status: OrderStatus;
  storeId: string;
  storeName: string;
  /** Mijoz do'konga qo'ng'iroq qilishi uchun. */
  storePhone: string | null;
  courierId: string | null;
  courierName: string | null;
  courierPhone: string | null;
  /**
   * Mijoz kontakti — SHARTLI maydonlar.
   *
   * Faqat quyidagilar ko'radi: shu buyurtma do'konining egasi, shu
   * buyurtmaga tayinlangan kuryer, SUPER_ADMIN (o'z mahallasida), ADMIN.
   * Boshqalarga `null` qaytadi — client'da yashirish YETARLI EMAS,
   * chunki javob DevTools'da ko'rinadi.
   */
  customerName: string | null;
  customerPhone: string | null;
  neighborhoodId: string;
  subtotalAmount: string;
  deliveryFee: string;
  totalAmount: string;
  deliveryAddress: string | null;
  customerNote: string | null;
  createdAt: string;
  /** Timer shu bo'yicha hisoblanadi. Faqat kutish bosqichida to'ldirilgan. */
  expiresAt: string | null;
  confirmedAt: string | null;
  /**
   * Kuryer buyurtmani do'kondan olgan payt. `null` bo'lsa — hali olmagan
   * (do'konga ketyapti) va voz kechishi mumkin; to'ldirilgan bo'lsa —
   * endi faqat yetkazadi, bekor qila olmaydi.
   */
  pickedUpAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  /** Bekor bo'lgan bo'lsa — sababi (do'kon, mijoz yoki admin kiritgan izoh). */
  cancelReason: string | null;
  /** Oxirgi kuryer qidiruvi hech kim javob bermay tugagan payt. */
  courierSearchFailedAt: string | null;
  /** Mijoz qoldirgan baho va izoh (`null` — hali baholanmagan). */
  review?: OrderReviewDto | null;
}

export interface OrderStatusHistoryDto {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface OrderDetailDto extends OrderDto {
  statusHistory: OrderStatusHistoryDto[];
}
