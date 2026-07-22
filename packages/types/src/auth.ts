import type { RoleName, UserRoleStatus } from './enums';

/**
 * Foydalanuvchining rol biriktirmasi — har bir userda aynan bittasi.
 *
 * Bu shunchaki "rol nomi" emas — bu "qaysi mahallada, qaysi do'kon/kuryer
 * yozuviga bog'langan holda" degan to'liq kontekst. Aynan shu sababli
 * activeRole `RoleName` emas, balki shu obyektga ishora qiladi.
 */
export interface RoleAssignment {
  userRoleId: string;
  role: RoleName;
  status: UserRoleStatus;
  /** STORE_OWNER / COURIER / SUPER_ADMIN uchun to'ldirilgan; ADMIN uchun null. */
  neighborhoodId: string | null;
  /** Faqat STORE_OWNER uchun. */
  storeId: string | null;
  /** Faqat COURIER uchun. */
  courierId: string | null;
}

/**
 * Har bir autentifikatsiyalangan so'rov uchun serverda QAYTA QURILADIGAN kontekst.
 *
 * MUHIM: bu obyekt hech qachon client'dan kelmaydi va JWT ichida saqlanmaydi.
 * U har so'rovda Redis cache yoki DB'dan yig'iladi — shuning uchun admin rolni
 * bekor qilganda, o'zgarish keyingi so'rovdayoq kuchga kiradi.
 */
export interface AuthContext {
  userId: string;
  /** Saytdan kiradigan adminda Telegram hisobi bo'lmasligi mumkin. */
  telegramId: string | null;
  isBlocked: boolean;
  tokenVersion: number;
  /**
   * Foydalanuvchining yagona roli.
   *
   * Nomi tarixiy — ilgari bu bir nechta rol orasidan har so'rovda hal
   * qilinadigan tanlov edi. Endi tanlov yo'q, lekin nom saqlab
   * qolindi: `auth.activeRole.role` / `.neighborhoodId` / `.storeId`
   * o'nlab guard va servisda ishlatiladi va ularning hech biri
   * o'zgarishi shart emas.
   */
  activeRole: RoleAssignment;
  /** activeRole.role asosida hisoblangan ruxsatlar to'plami. */
  permissions: ReadonlySet<string>;
  /** Refresh token oilasining id'si — logout va reuse detection uchun. */
  sessionId: string;
}

/** Redis'da cache'lanadigan qism. */
export type CachedIdentity = Pick<
  AuthContext,
  'userId' | 'telegramId' | 'isBlocked' | 'tokenVersion'
> & {
  /**
   * `null` — rol SUSPENDED yoki umuman biriktirilmagan. Bunday
   * foydalanuvchi autentifikatsiyadan o'tadi, lekin hech qanday
   * himoyalangan amalni bajara olmaydi.
   */
  role: RoleAssignment | null;
  /**
   * `true` — foydalanuvchida rol BOR, lekin u SUSPENDED (super admin
   * bloklagan). `role: null` bo'lgan ikki holatni ajratadi: "bloklangan"
   * va "umuman rolsiz". `resolveActiveRole` shu asosda turli xabar beradi.
   */
  suspended: boolean;
};

// ─────────────────────────────────────────────────────────────────────
// JWT
// ─────────────────────────────────────────────────────────────────────

export const TokenType = {
  ACCESS: 'access',
} as const;

export type TokenType = (typeof TokenType)[keyof typeof TokenType];

/**
 * Access token payload.
 *
 * Diqqat: bu yerda ROL YO'Q. Rol JWT'ga yozilsa, bekor qilingan rol
 * token muddati tugagunga qadar (15 daq) kuchda qolardi.
 */
export interface AccessTokenPayload {
  /** userId */
  sub: string;
  /** sessionId (refresh token familyId) */
  sid: string;
  /** User.tokenVersion — global bekor qilish uchun */
  ver: number;
  /** Token turi — refresh/access aralashib ketishining oldini oladi */
  typ: TokenType;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
}

// ─────────────────────────────────────────────────────────────────────
// API DTO'lari
// ─────────────────────────────────────────────────────────────────────

export interface AuthenticatedUserDto {
  id: string;
  /** Saytdan kiradigan adminda Telegram hisobi bo'lmasligi mumkin. */
  telegramId: string | null;
  firstName: string;
  lastName: string | null;
  telegramUsername: string | null;
  phoneNumber: string | null;
}

export interface RoleAssignmentDto {
  userRoleId: string;
  role: RoleName;
  neighborhoodId: string | null;
  neighborhoodName: string | null;
  storeId: string | null;
  courierId: string | null;
}

export interface AuthSessionDto {
  accessToken: string;
  refreshToken: string;
  /** Access token amal qilish muddati (soniyalarda) — client refresh'ni rejalashtiradi. */
  expiresIn: number;
  user: AuthenticatedUserDto;
  /** Yagona rol — client shu asosda qaysi interfeysni ochishni hal qiladi. */
  role: RoleAssignmentDto;
  permissions: string[];
}
