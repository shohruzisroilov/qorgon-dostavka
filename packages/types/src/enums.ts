/**
 * Domain enum'lari.
 *
 * NEGA Prisma'dan import qilinmaydi?
 * `@prisma/client` — og'ir, Node-only runtime paket. Uni frontend bundle'iga
 * tortib kirish mumkin emas. Shuning uchun enum qiymatlari shu yerda mustaqil
 * e'lon qilinadi va backend tomonida compile-time tekshiruv (assertEnumParity)
 * ular Prisma enum'lari bilan mos ekanini kafolatlaydi.
 */

export const RoleName = {
  CUSTOMER: 'CUSTOMER',
  STORE_OWNER: 'STORE_OWNER',
  COURIER: 'COURIER',
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
} as const;

export type RoleName = (typeof RoleName)[keyof typeof RoleName];

export const ROLE_NAMES = Object.values(RoleName);

export const UserRoleStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const;

export type UserRoleStatus = (typeof UserRoleStatus)[keyof typeof UserRoleStatus];

/** Telegram Mini App orqali ishlaydigan rollar. */
export const MINI_APP_ROLES: readonly RoleName[] = [
  RoleName.CUSTOMER,
  RoleName.STORE_OWNER,
  RoleName.COURIER,
];

/** Web Admin Panel orqali ishlaydigan rollar. */
export const ADMIN_PANEL_ROLES: readonly RoleName[] = [
  RoleName.SUPER_ADMIN,
  RoleName.ADMIN,
];

/**
 * Mahallaga bog'lanishi SHART bo'lgan rollar.
 * ADMIN — global (mahallasiz), CUSTOMER — manzili orqali dinamik aniqlanadi.
 */
export const NEIGHBORHOOD_SCOPED_ROLES: readonly RoleName[] = [
  RoleName.STORE_OWNER,
  RoleName.COURIER,
  RoleName.SUPER_ADMIN,
];
