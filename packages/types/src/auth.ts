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

// ─────────────────────────────────────────────────────────────────────
// Qurilma logini (native ilova) — Telegram deep-link orqali
// ─────────────────────────────────────────────────────────────────────

/**
 * Deep-link login so'rovining holati.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega Mini App'dagi kabi bitta so'rov bilan bo'lmaydi
 *
 *  Mini App ichida Telegram `initData` beradi — imzolangan, tayyor
 *  identity. Native ilovada u YO'Q, chunki ilova Telegram webview'i
 *  emas. Shuning uchun identity Telegramning O'ZIDAN olinadi:
 *  foydalanuvchi botga o'tadi, bot webhook'i esa serverga uning
 *  haqiqiy `telegramId` sini keltiradi (u Telegram serveridan
 *  keladi, clientdan emas — ya'ni qalbakilashtirib bo'lmaydi).
 *
 *  Bu oqim vaqt bo'yicha cho'ziladi: ilova so'rov ochadi, foydalanuvchi
 *  boshqa dasturga o'tadi, keyin qaytadi. Holat shu oraliqda serverda
 *  yashaydi va ilova uni so'rab turadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export const DeviceAuthStatus = {
  /** So'rov ochildi; foydalanuvchi hali botga o'tmagan. */
  PENDING: 'PENDING',
  /** Botga `/start` yubordi — endi xabardagi tugmani bosishi kerak. */
  AWAITING_CONFIRMATION: 'AWAITING_CONFIRMATION',
  /** Tasdiqladi — keyingi so'rov sessiya qaytaradi. */
  CONFIRMED: 'CONFIRMED',
  /** "Bu men emas" bosildi — sessiya berilmaydi. */
  REJECTED: 'REJECTED',
} as const;

export type DeviceAuthStatus = (typeof DeviceAuthStatus)[keyof typeof DeviceAuthStatus];

export interface DeviceAuthStartDto {
  /**
   * Deep-link ichida ketadi va shu sababli OSHKOR: uni Telegram
   * chatida ko'rgan har kim o'qiy oladi. Sessiyani ochish uchun
   * yolg'iz o'zi YETARLI EMAS.
   */
  nonce: string;
  /**
   * Qurilmadan CHIQMAYDIGAN sir. Faqat shuni bilgan qurilma tayyor
   * sessiyani ola oladi — deep-link'ni ko'rgan begona odam emas.
   */
  pollSecret: string;
  /** Ilova shu manzilni ochadi: `https://t.me/<bot>?start=auth_<nonce>`. */
  deepLink: string;
  /** So'rov necha soniyadan keyin kuchini yo'qotadi. */
  expiresIn: number;
  /** Ilova qanchadan keyin qayta so'rashi kerak (server tavsiyasi). */
  pollIntervalSeconds: number;
}

export interface DeviceAuthPollDto {
  status: DeviceAuthStatus;
  /** Faqat `CONFIRMED` da to'ldiriladi, qolgan holatlarda `null`. */
  session: AuthSessionDto | null;
}
