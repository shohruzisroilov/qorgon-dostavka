/**
 * Xato kodlari.
 *
 * XAVFSIZLIK QOIDASI: auth bilan bog'liq xatolar ATAYLAB umumiy.
 * Masalan "user topilmadi" va "token noto'g'ri" — ikkalasi ham
 * INVALID_CREDENTIALS. Aks holda hujumchi javoblar farqidan qaysi
 * telegramId tizimda ro'yxatdan o'tganini aniqlab olishi mumkin
 * (user enumeration).
 */
export const ErrorCode = {
  // 400
  VALIDATION_ERROR: 'VALIDATION_ERROR',

  // 401
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  SESSION_REVOKED: 'SESSION_REVOKED',

  // 403
  FORBIDDEN: 'FORBIDDEN',
  USER_BLOCKED: 'USER_BLOCKED',
  NO_ACTIVE_ROLE: 'NO_ACTIVE_ROLE',
  ROLE_NOT_ASSIGNED: 'ROLE_NOT_ASSIGNED',
  ROLE_SUSPENDED: 'ROLE_SUSPENDED',
  INSUFFICIENT_PERMISSION: 'INSUFFICIENT_PERMISSION',
  OUT_OF_SCOPE: 'OUT_OF_SCOPE',

  // 404 / 409 / 429 / 500
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',

  // ── Domenga xos ────────────────────────────────────────────────
  // Invite codes
  INVITE_CODE_INVALID: 'INVITE_CODE_INVALID',
  INVITE_CODE_ALREADY_USED: 'INVITE_CODE_ALREADY_USED',
  INVITE_CODE_EXPIRED: 'INVITE_CODE_EXPIRED',
  INVITE_CODE_REVOKED: 'INVITE_CODE_REVOKED',

  // Rollar
  ROLE_ALREADY_ASSIGNED: 'ROLE_ALREADY_ASSIGNED',
  STORE_ALREADY_CLAIMED: 'STORE_ALREADY_CLAIMED',
  COURIER_ALREADY_CLAIMED: 'COURIER_ALREADY_CLAIMED',

  // Buyurtma / moliya (keyingi modullar uchun)
  INVALID_ORDER_TRANSITION: 'INVALID_ORDER_TRANSITION',
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
  STORE_INACTIVE: 'STORE_INACTIVE',
  COURIER_UNAVAILABLE: 'COURIER_UNAVAILABLE',
  NEIGHBORHOOD_NOT_RESOLVED: 'NEIGHBORHOOD_NOT_RESOLVED',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  /** Client'ga QAYTARILMAYDI — faqat server log'iga tushadi. */
  readonly internalDetail?: string;
  readonly details?: unknown;

  constructor(params: {
    statusCode: number;
    code: ErrorCode;
    message: string;
    internalDetail?: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'AppError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.internalDetail = params.internalDetail;
    this.details = params.details;
    Error.captureStackTrace?.(this, AppError);
  }

  /**
   * `message` — client ko'radigan matn. U ATAYLAB umumiy: qaysi bosqichda
   * (imzo, muddat, user topilmadi) xato bo'lganini oshkor qilmaydi, aks
   * holda hujumchi javoblar farqidan foydali ma'lumot yig'a oladi.
   * Aniq sabab `internalDetail`da — u faqat server log'iga tushadi.
   */
  static unauthenticated(
    code: ErrorCode = ErrorCode.UNAUTHENTICATED,
    internalDetail?: string,
    message = 'Autentifikatsiya talab qilinadi',
  ) {
    return new AppError({ statusCode: 401, code, message, internalDetail });
  }

  static forbidden(code: ErrorCode, message: string, internalDetail?: string) {
    return new AppError({ statusCode: 403, code, message, internalDetail });
  }

  static notFound(message = 'Topilmadi') {
    return new AppError({ statusCode: 404, code: ErrorCode.NOT_FOUND, message });
  }

  static conflict(message: string) {
    return new AppError({ statusCode: 409, code: ErrorCode.CONFLICT, message });
  }

  static validation(message: string, details?: unknown) {
    return new AppError({
      statusCode: 400,
      code: ErrorCode.VALIDATION_ERROR,
      message,
      details,
    });
  }
}
