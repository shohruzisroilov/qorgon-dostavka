/**
 * Admin panel API javoblarining shakllari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu fayl bor
 *
 *  Ilgari bu ma'lumotlar `any[]` edi. `any` bilan `s.nmae` yozsangiz
 *  TypeScript indamaydi — xato faqat brauzerda, `undefined` sifatida
 *  ko'rinadi. Bu yerdagi tiplar aynan backend qaytaradigan maydonlarni
 *  aks ettiradi, shuning uchun nom xatosi darhol typecheck'da chiqadi.
 *
 *  Manba: `apps/api/src/modules/admin/admin-global.routes.ts` va
 *  `admin-*.routes.ts` fayllaridagi `reply.send({ data: ... })`.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Do'kon va kuryer holati (`StoreStatus`, `CourierStatus`).
 *
 * Rol biriktirmasi esa boshqa enum ishlatadi (`UserRoleStatus`:
 * ACTIVE / SUSPENDED) — shuning uchun ikkitasi alohida.
 */
export type EntityStatus = 'ACTIVE' | 'INACTIVE';

/** Rol biriktirmasi holati (`UserRoleStatus`). */
export type RoleStatus = 'ACTIVE' | 'SUSPENDED';

// ── SUPER_ADMIN: o'z mahallasi ────────────────────────────────────────

export interface AdminStore {
  id: string;
  name: string;
  category: string | null;
  address: string | null;
  phoneNumber: string | null;
  neighborhoodId: string;
  status: EntityStatus;
  /** Do'konchining o'z smenasi: ochiq (true) yoki yopiq (false). */
  isOpen: boolean;
  /** Nisbiy yo'l (`/uploads/stores/<uuid>.jpg`) yoki `null`. */
  imageUrl?: string | null;
  /** Balans (so'm) — admin ro'yxatida backend qaytaradi. */
  balance?: number | null;
  /**
   * Shu do'kon uchun alohida kelishilgan komissiya (so'm).
   * `null` — mahalla tarifi ishlaydi.
   */
  commissionAmount?: string | null;
}

export interface AdminCourier {
  id: string;
  fullName: string;
  vehicleType: string | null;
  phoneNumber: string | null;
  neighborhoodId: string;
  status: EntityStatus;
  isOnline: boolean;
  /** Balans (so'm) — admin ro'yxatida backend qaytaradi. */
  balance?: number | null;
}

export interface AdminOrder {
  id: string;
  orderCode: string;
  status: string;
  storeName: string | null;
  courierName: string | null;
  /* Mijoz kontakti API'da rolga qarab proyeksiya qilinadi (`toOrderDto`) —
     super-admin o'z mahallasidagi buyurtmalarda uni to'liq ko'radi. */
  customerName: string | null;
  customerPhone: string | null;
  customerNote: string | null;
  deliveryAddress: string | null;
  /** Do'kon tasdiqlash muddati; tasdiqlangandan keyin `null`. */
  expiresAt: string | null;
  totalAmount: string;
  cancelReason?: string | null;
}

/** `/admin/users` — mahalladagi rol biriktirmalari (foydalanuvchi emas). */
export interface AdminUserRole {
  id: string;
  /** Foydalanuvchi (User) ID'si — o'chirish `/admin/users/:userId` uchun. */
  userId: string;
  fullName: string;
  telegramUsername: string | null;
  username: string | null;
  roleName: string;
  status: RoleStatus;
}

/**
 * Mahalla tariflari.
 *
 * Summalar STRING — pul qiymatlari backend'da `Decimal`, va ularni
 * `number` ga aylantirish yaxlitlash xatosini keltirib chiqaradi.
 */
export interface AdminSettings {
  commissionStoreAmount: string;
  commissionCourierAmount: string;
  orderConfirmTimeoutMinutes: string;
  orderDeliveryFee: string;
}

// ── ADMIN (global): butun tizim ───────────────────────────────────────

export interface Neighborhood {
  id: string;
  name: string;
  region: string | null;
  /**
   * `false` — mahalla bloklangan: onboarding'da mijozlarga ko'rinmaydi
   * va unga yangi mijoz bog'lana olmaydi. Ma'lumot saqlanadi.
   */
  isActive: boolean;
}

export interface GlobalUserRole {
  id: string;
  roleName: string;
  /** Global rollar (ADMIN) uchun `null`. */
  neighborhoodId: string | null;
  /** Global rollar (ADMIN) uchun `null`. */
  neighborhoodName: string | null;
  status: RoleStatus;
}

export interface GlobalUser {
  id: string;
  firstName: string;
  lastName: string | null;
  telegramUsername: string | null;
  username: string | null;
  phoneNumber: string | null;
  isBlocked: boolean;
  createdAt: string;
  /** Yagona rol. `null` — hech qanday rol biriktirilmagan. */
  role: GlobalUserRole | null;
}

export interface OverallStats {
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  revenue: number;
  deliveryVolume: number;
  feesCollected: number;
  activeStores: number;
  activeCouriers: number;
}

export interface CourierStat {
  id: string;
  fullName: string;
  balance: number;
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  earnings: number;
}

export interface StoreStat {
  id: string;
  name: string;
  balance: number;
  totalOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  sales: number;
}

export interface BalanceTotals {
  totalStoreBalance: number;
  totalCourierBalance: number;
}

export interface GlobalStats {
  overall: OverallStats;
  couriers: CourierStat[];
  stores: StoreStat[];
  balances: BalanceTotals;
}

// ── Modal yordamchi tiplari ───────────────────────────────────────────

/**
 * Balans o'zgartirish oynasining nishoni.
 *
 * `balanceId` ga do'kon yoki kuryer ID'si beriladi — backend uni
 * `storeId`/`courierId` bo'yicha ham topa oladi
 * (`balance.service.ts` → `adjustBalance`).
 */
export interface BalanceTarget {
  balanceId: string;
  ownerName: string;
}

export interface CreatedInvite {
  code: string;
}

/**
 * Global admin tab'lari.
 *
 * SUPER_ADMIN tab'laridan (`AdminTabType`) ATAYLAB alohida: ilgari
 * ikkalasi bitta holatni bo'lishardi, natijada global panelda
 * "Mahallar" tab'i ichki nomi `settings`, "Super Adminlar" esa
 * `users` bo'lib qolgan edi — kodni o'qiganda chalg'itadi.
 */
export type GlobalTabType = 'stats' | 'neighborhoods' | 'superAdmins' | 'users' | 'settings';
