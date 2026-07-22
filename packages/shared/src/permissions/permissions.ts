import { RoleName } from '@qorgon/types';

/**
 * Ruxsatlar katalogi.
 *
 * Nomlash konventsiyasi: `<resurs>:<amal>[:<qamrov>]`
 *   :own          — faqat o'ziga tegishli yozuv
 *   :neighborhood — o'z mahallasi doirasidagi barcha yozuvlar
 *   :all          — tizim bo'ylab barcha yozuvlar
 *
 * Qamrov (`:own` / `:neighborhood`) permission BORLIGINI bildiradi, lekin
 * aniq yozuvga egalikni TEKSHIRMAYDI — buni handler ichidagi scope guard
 * bajaradi. Ya'ni `order:read:own` — "o'z buyurtmalarini o'qiy oladi" degani,
 * "shu buyurtma uniki" degani emas.
 */
export const Permission = {
  // ── Orders ─────────────────────────────────────────────────────────
  ORDER_CREATE: 'order:create',
  ORDER_READ_OWN: 'order:read:own',
  ORDER_READ_NEIGHBORHOOD: 'order:read:neighborhood',
  ORDER_READ_ALL: 'order:read:all',
  ORDER_CONFIRM: 'order:confirm',
  ORDER_REJECT: 'order:reject',
  ORDER_ASSIGN_COURIER: 'order:assign_courier',
  ORDER_ACCEPT: 'order:accept',
  ORDER_UPDATE_DELIVERY_STATUS: 'order:update_delivery_status',
  ORDER_CANCEL_OWN: 'order:cancel:own',
  ORDER_CANCEL_ANY: 'order:cancel:any',

  // ── Stores ─────────────────────────────────────────────────────────
  STORE_READ: 'store:read',
  STORE_CREATE: 'store:create',
  STORE_MANAGE_OWN: 'store:manage:own',
  STORE_MANAGE_NEIGHBORHOOD: 'store:manage:neighborhood',
  STORE_MANAGE_ALL: 'store:manage:all',

  // ── Products ───────────────────────────────────────────────────────
  PRODUCT_READ: 'product:read',
  PRODUCT_MANAGE_OWN: 'product:manage:own',

  // ── Couriers ───────────────────────────────────────────────────────
  COURIER_READ_NEIGHBORHOOD: 'courier:read:neighborhood',
  COURIER_CREATE: 'courier:create',
  COURIER_MANAGE_NEIGHBORHOOD: 'courier:manage:neighborhood',
  COURIER_MANAGE_ALL: 'courier:manage:all',
  COURIER_UPDATE_OWN_STATUS: 'courier:update_status:own',

  // ── Invite codes ───────────────────────────────────────────────────
  INVITE_CREATE: 'invite:create',
  INVITE_REVOKE: 'invite:revoke',
  /** Har qanday autentifikatsiyalangan user kodni faollashtira oladi. */
  INVITE_REDEEM: 'invite:redeem',

  // ── Balance ────────────────────────────────────────────────────────
  BALANCE_READ_OWN: 'balance:read:own',
  BALANCE_READ_NEIGHBORHOOD: 'balance:read:neighborhood',
  BALANCE_READ_ALL: 'balance:read:all',
  BALANCE_TOPUP: 'balance:topup',
  BALANCE_ADJUST: 'balance:adjust',

  // ── Neighborhoods ──────────────────────────────────────────────────
  NEIGHBORHOOD_READ: 'neighborhood:read',
  NEIGHBORHOOD_MANAGE: 'neighborhood:manage',

  // ── Users & system ─────────────────────────────────────────────────
  USER_READ_NEIGHBORHOOD: 'user:read:neighborhood',
  USER_READ_ALL: 'user:read:all',
  USER_BLOCK: 'user:block',
  USER_DELETE: 'user:delete',
  /** O'z mahallasidagi foydalanuvchini o'chirish (SUPER_ADMIN). */
  USER_DELETE_NEIGHBORHOOD: 'user:delete:neighborhood',
  USER_ASSIGN_ROLE: 'user:assign_role',
  /**
   * Kuryer/do'konchi rolini olib tashlab, foydalanuvchini CUSTOMER'ga
   * qaytarish. Qamrov (o'z mahallasi, ADMIN/SUPER_ADMIN'ga tegmaslik)
   * `USER_BLOCK` kabi handler ichida `auth.activeRole` bo'yicha
   * tekshiriladi — shu sabab bitta permission ikkala rolga ham beriladi.
   */
  USER_REVERT_ROLE: 'user:revert_role',
  AUDIT_READ_NEIGHBORHOOD: 'audit:read:neighborhood',
  AUDIT_READ_ALL: 'audit:read:all',
  SETTINGS_MANAGE: 'settings:manage',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

/**
 * Rol → ruxsatlar xaritasi.
 *
 * ATAYLAB wildcard/meros ishlatilmadi. ADMIN uchun ham har bir ruxsat
 * ochiq yozilgan, chunki `'*'` yoki `extends` naqshi bilan yangi permission
 * qo'shilganda u JIMGINA barcha yuqori rollarga tarqalib ketadi. Ochiq ro'yxat
 * esa har bir yangi ruxsatni ongli qaror qabul qilishga majbur qiladi va
 * code review'da ko'rinadi.
 */
export const ROLE_PERMISSIONS: Readonly<Record<RoleName, readonly Permission[]>> = {
  [RoleName.CUSTOMER]: [
    Permission.ORDER_CREATE,
    Permission.ORDER_READ_OWN,
    Permission.ORDER_CANCEL_OWN,
    Permission.STORE_READ,
    Permission.PRODUCT_READ,
    Permission.NEIGHBORHOOD_READ,
    Permission.INVITE_REDEEM,
  ],

  [RoleName.STORE_OWNER]: [
    Permission.ORDER_READ_OWN,
    Permission.ORDER_CONFIRM,
    Permission.ORDER_REJECT,
    Permission.ORDER_ASSIGN_COURIER,
    Permission.STORE_READ,
    Permission.STORE_MANAGE_OWN,
    Permission.PRODUCT_READ,
    Permission.PRODUCT_MANAGE_OWN,
    Permission.COURIER_READ_NEIGHBORHOOD,
    Permission.BALANCE_READ_OWN,
    Permission.NEIGHBORHOOD_READ,
  ],

  [RoleName.COURIER]: [
    Permission.ORDER_READ_OWN,
    Permission.ORDER_ACCEPT,
    Permission.ORDER_UPDATE_DELIVERY_STATUS,
    Permission.STORE_READ,
    Permission.COURIER_UPDATE_OWN_STATUS,
    Permission.BALANCE_READ_OWN,
    Permission.NEIGHBORHOOD_READ,
  ],

  [RoleName.SUPER_ADMIN]: [
    Permission.ORDER_READ_NEIGHBORHOOD,
    Permission.ORDER_CANCEL_ANY,
    Permission.STORE_READ,
    Permission.STORE_CREATE,
    Permission.STORE_MANAGE_NEIGHBORHOOD,
    Permission.PRODUCT_READ,
    Permission.COURIER_READ_NEIGHBORHOOD,
    Permission.COURIER_CREATE,
    Permission.COURIER_MANAGE_NEIGHBORHOOD,
    Permission.INVITE_CREATE,
    Permission.INVITE_REVOKE,
    Permission.BALANCE_READ_NEIGHBORHOOD,
    Permission.BALANCE_TOPUP,
    Permission.BALANCE_ADJUST,
    Permission.USER_READ_NEIGHBORHOOD,
    // O'z mahallasidagi foydalanuvchini bloklaydi va o'chiradi. Qamrov
    // (mahalla mosligi, ADMIN/SUPER_ADMIN'ga tegmaslik) handler ichida
    // `auth.activeRole` bo'yicha tekshiriladi.
    Permission.USER_BLOCK,
    Permission.USER_DELETE_NEIGHBORHOOD,
    // Kuryer/do'konchini CUSTOMER'ga qaytaradi (rolдан bo'shatish).
    Permission.USER_REVERT_ROLE,
    Permission.AUDIT_READ_NEIGHBORHOOD,
    Permission.NEIGHBORHOOD_READ,
    // Tarif va timerni o'z mahallasi uchun belgilaydi.
    //
    // Ilgari bu ruxsat ATAYLAB berilmagan edi va bu TO'G'RI edi:
    // sozlamalar global bo'lgani uchun bitta mahalla admini butun
    // tizim komissiyasini o'zgartira olardi. Endi `SystemSettings`
    // da `neighborhoodId` bor va `admin-settings.routes.ts` qamrovni
    // `auth.activeRole` dan oladi — super admin faqat o'z mahallasiga
    // yoza oladi, global standartga tegolmaydi.
    Permission.SETTINGS_MANAGE,
  ],

  [RoleName.ADMIN]: [
    Permission.ORDER_READ_ALL,
    Permission.ORDER_CANCEL_ANY,
    Permission.STORE_READ,
    Permission.STORE_CREATE,
    Permission.STORE_MANAGE_ALL,
    Permission.PRODUCT_READ,
    Permission.COURIER_CREATE,
    Permission.COURIER_MANAGE_ALL,
    Permission.INVITE_CREATE,
    Permission.INVITE_REVOKE,
    Permission.BALANCE_READ_ALL,
    Permission.BALANCE_TOPUP,
    Permission.BALANCE_ADJUST,
    Permission.NEIGHBORHOOD_READ,
    Permission.NEIGHBORHOOD_MANAGE,
    Permission.USER_READ_ALL,
    Permission.USER_BLOCK,
    Permission.USER_DELETE,
    Permission.USER_ASSIGN_ROLE,
    Permission.USER_REVERT_ROLE,
    Permission.AUDIT_READ_ALL,
    Permission.SETTINGS_MANAGE,
  ],
};

/**
 * Rol uchun ruxsatlarni O(1) tekshiriladigan Set ko'rinishida oldindan hisoblaymiz.
 *
 * `Object.fromEntries` ishlatilmadi — u `Record<string, ...>` qaytaradi va
 * `Record<RoleName, ...>` ga cast qilish kerak bo'lardi. Cast esa yangi rol
 * qo'shilib, bu yerga tushmay qolgan holatni yashirib yuboradi. Quyidagi
 * `reduce` esa `ROLE_PERMISSIONS` kalitlaridan quriladi, ya'ni ikkalasi
 * har doim izchil.
 */
const PERMISSION_SETS = (
  Object.keys(ROLE_PERMISSIONS) as RoleName[]
).reduce<Record<RoleName, ReadonlySet<Permission>>>(
  (acc, role) => {
    acc[role] = new Set(ROLE_PERMISSIONS[role]);
    return acc;
  },
  {} as Record<RoleName, ReadonlySet<Permission>>,
);

const EMPTY_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>();

export function getPermissionsForRole(role: RoleName): ReadonlySet<Permission> {
  return PERMISSION_SETS[role] ?? EMPTY_PERMISSIONS;
}

export function roleHasPermission(role: RoleName, permission: Permission): boolean {
  return PERMISSION_SETS[role]?.has(permission) ?? false;
}
