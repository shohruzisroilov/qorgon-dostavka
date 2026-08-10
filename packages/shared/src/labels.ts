/**
 * Enum qiymatlarining odam o'qiydigan nomlari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bitta joyda
 *
 *  Ma'lumotlar bazasidagi `WAITING_FOR_STORE`, `SUSPENDED`,
 *  `STORE_OWNER` — bu DASTURCHI uchun kalitlar. Ular ekranga chiqmasligi
 *  kerak: do'kon egasi "WAITING_FOR_STORE" nima ekanini bilmaydi, va
 *  bilishi ham shart emas.
 *
 *  Ilgari yorliqlar ikki joyda yashardi: mini-app'da
 *  `@qorgon/design/order.tsx` ichida, admin'da esa `OrdersTab.tsx` da
 *  qayta yozilgan holda. Qolgan jadvallarda (foydalanuvchi, kuryer,
 *  do'kon, rol) esa umuman yo'q edi va xom kalit to'g'ridan-to'g'ri
 *  ekranga chiqardi.
 *
 *  Bu fayl — yagona manba. Yangi enum qiymati qo'shilsa, TypeScript
 *  shu yerda ham yorliq talab qiladi (`Record<...>` to'liq bo'lishi
 *  shart), ya'ni yorliqsiz qiymat jimgina o'tib keta olmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */

import { RoleName, UserRoleStatus } from '@qorgon/types';
import { OrderStatus } from '@qorgon/types';

/** Buyurtma bosqichi. */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  [OrderStatus.NEW]: 'Yangi',
  [OrderStatus.WAITING_FOR_STORE]: 'Javob kutilmoqda',
  [OrderStatus.STORE_ACCEPTED]: 'Qabul qilindi',
  [OrderStatus.COURIER_SEARCHING]: 'Kuryer qidirilmoqda',
  [OrderStatus.COURIER_ASSIGNED]: 'Kuryer kutilmoqda',
  [OrderStatus.IN_PROGRESS]: "Yo'lda",
  [OrderStatus.COMPLETED]: 'Yetkazildi',
  [OrderStatus.CANCELLED]: 'Bekor qilindi',
};

/** Foydalanuvchi rolining holati (`UserRole.status`). */
export const USER_ROLE_STATUS_LABEL: Record<UserRoleStatus, string> = {
  [UserRoleStatus.ACTIVE]: 'Faol',
  [UserRoleStatus.SUSPENDED]: 'Bloklangan',
};

/** Rol nomi. */
export const ROLE_LABEL: Record<RoleName, string> = {
  [RoleName.CUSTOMER]: 'Mijoz',
  [RoleName.STORE_OWNER]: "Do'kon egasi",
  [RoleName.COURIER]: 'Kuryer',
  [RoleName.SUPER_ADMIN]: 'Super admin',
  [RoleName.ADMIN]: 'Administrator',
};

/**
 * Do'kon va kuryer holati.
 *
 * Prisma'da bular alohida enum (`StoreStatus`, `CourierStatus`), lekin
 * qiymatlari bir xil — ACTIVE / INACTIVE. Bitta jadval yetarli.
 *
 * `INACTIVE` = "Bloklangan", "Faolsiz" emas: bu holatga admin
 * "Bloklash" tugmasi orqali o'tkazadi, ya'ni foydalanuvchi uchun bu
 * bloklashning natijasi. Tugma nomi bilan holat nomi bir xil so'zda
 * bo'lishi kerak.
 */
export const ENTITY_STATUS_LABEL: Record<'ACTIVE' | 'INACTIVE', string> = {
  ACTIVE: 'Faol',
  INACTIVE: 'Bloklangan',
};

/** Taklif kodi holati. */
export const INVITE_STATUS_LABEL: Record<
  'PENDING' | 'USED' | 'EXPIRED' | 'REVOKED',
  string
> = {
  PENDING: 'Kutilmoqda',
  USED: 'Ishlatilgan',
  EXPIRED: 'Muddati o\'tgan',
  REVOKED: 'Bekor qilingan',
};

/**
 * Balans harakati turi.
 *
 * Ro'yxat `schema.prisma` dagi `BalanceTransactionType` ning TO'LIQ
 * nusxasi — `labels.test.ts` buni tekshiradi. Ba'zi qiymatlar hozircha
 * faqat bazada bor va API ularni yozmaydi (`COMMISSION_DEDUCTION`,
 * `ADJUSTMENT`, `REFUND`), lekin eski yozuvlar bo'lishi mumkin va
 * ular ham o'qilishli ko'rinishi kerak.
 */
export const BALANCE_TX_LABEL: Record<
  | 'CREDIT'
  | 'DEBIT'
  | 'ORDER_FEE'
  | 'ADMIN_ADJUSTMENT'
  | 'TOPUP'
  | 'COMMISSION_DEDUCTION'
  | 'ADJUSTMENT'
  | 'REFUND',
  string
> = {
  CREDIT: 'Kirim',
  DEBIT: 'Chiqim',
  ORDER_FEE: 'Buyurtma to\'lovi',
  ADMIN_ADJUSTMENT: 'Admin tuzatishi',
  TOPUP: "To'ldirish",
  COMMISSION_DEDUCTION: 'Komissiya ushlanmasi',
  ADJUSTMENT: 'Tuzatish',
  REFUND: 'Qaytarim',
};

/**
 * Yorliqni jadvaldan oladi; topilmasa — kalitni o'qilishli holga keltiradi.
 *
 * Zaxira yo'l ATAYLAB xom kalitni QAYTARMAYDI. Agar backend kutilmagan
 * qiymat yuborsa (masalan yangi status qo'shilgan, frontend hali
 * yangilanmagan), foydalanuvchi "COURIER_SEARCHING" emas,
 * "Courier searching" ko'radi — ideal emas, lekin o'qilishli va ekranni
 * buzmaydi.
 */
export function humanizeKey(key: string): string {
  const text = key.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Buyurtma bosqichining nomi. `pickedUpAt` berilsa `IN_PROGRESS` bosqichini do'konga ketyapti/mahsulot olindi deb ajratadi. */
export function orderStatusLabel(status: string, pickedUpAt?: string | Date | null): string {
  if (status === OrderStatus.IN_PROGRESS) {
    return pickedUpAt ? "Yo'lda" : "Do'konga ketyapti";
  }
  return ORDER_STATUS_LABEL[status as OrderStatus] ?? humanizeKey(status);
}

/** Tarixdagi izohdan qavs ichidagi xom keylarni (masalan: (NEW), (WAITING_FOR_STORE)) tozalaydi. */
export function cleanNote(note?: string | null): string | null {
  if (!note) return null;
  const cleaned = note.replace(/\s*\([A-Z_]+\)/g, '').trim();
  return cleaned || null;
}

/** Rol holati (faol / bloklangan). */
export function userRoleStatusLabel(status: string): string {
  return USER_ROLE_STATUS_LABEL[status as UserRoleStatus] ?? humanizeKey(status);
}

/** Rol nomi. */
export function roleLabel(role: string): string {
  return ROLE_LABEL[role as RoleName] ?? humanizeKey(role);
}

/** Do'kon yoki kuryer holati. */
export function entityStatusLabel(status: string): string {
  return (
    ENTITY_STATUS_LABEL[status as 'ACTIVE' | 'INACTIVE'] ??
    USER_ROLE_STATUS_LABEL[status as UserRoleStatus] ??
    humanizeKey(status)
  );
}

/** Taklif kodi holati. */
export function inviteStatusLabel(status: string): string {
  return (
    INVITE_STATUS_LABEL[status as keyof typeof INVITE_STATUS_LABEL] ??
    humanizeKey(status)
  );
}

/** Balans harakati turi. */
export function balanceTxLabel(type: string): string {
  return (
    BALANCE_TX_LABEL[type as keyof typeof BALANCE_TX_LABEL] ?? humanizeKey(type)
  );
}
