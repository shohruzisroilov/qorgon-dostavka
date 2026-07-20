import { RoleName, type AuthContext } from '@qorgon/types';
import { AppError, ErrorCode } from '../errors/app-error';

/**
 * Qamrov (scope) guard'lari.
 *
 * Permission guard "shu turdagi amalni qila oladimi?" degan savolga javob
 * beradi. Scope guard esa "AYNAN SHU YOZUV ustidan qila oladimi?" degan
 * savolga. Ikkalasi ham kerak:
 *
 *   requirePermission(ORDER_CONFIRM)  → "do'konchi buyurtma tasdiqlay oladi"
 *   assertStoreScope(auth, order)     → "lekin faqat O'Z do'konining buyurtmasini"
 *
 * Birinchisisiz — har kim tasdiqlaydi. Ikkinchisisiz — har qanday do'konchi
 * BOSHQA do'konning buyurtmasini tasdiqlaydi (klassik IDOR).
 */

/**
 * SUPER_ADMIN faqat o'z mahallasi doirasida ishlaydi.
 * ADMIN — global, mahalla cheklovi yo'q.
 */
export function assertNeighborhoodScope(
  auth: AuthContext,
  resourceNeighborhoodId: string | null,
): void {
  if (auth.activeRole.role === RoleName.ADMIN) {
    return; // ADMIN — global qamrov
  }

  const ownNeighborhoodId = auth.activeRole.neighborhoodId;

  if (!ownNeighborhoodId) {
    throw AppError.forbidden(
      ErrorCode.OUT_OF_SCOPE,
      'Rolingiz mahallaga bog\'lanmagan',
      `user=${auth.userId} rol="${auth.activeRole.role}" da neighborhoodId yo'q`,
    );
  }

  if (resourceNeighborhoodId !== ownNeighborhoodId) {
    // Xato xabari ATAYLAB umumiy: "boshqa mahallaga tegishli" deyish
    // hujumchiga resurs MAVJUDLIGINI tasdiqlab qo'yadi. 404 kabi
    // tuyuladigan javob afzalroq bo'lardi, lekin bu yerda 403 bilan
    // cheklanamiz va tafsilotni faqat log'ga yozamiz.
    throw AppError.forbidden(
      ErrorCode.OUT_OF_SCOPE,
      'Bu resursga kirish huquqingiz yo\'q',
      `user=${auth.userId} mahalla=${ownNeighborhoodId}, resurs mahallasi=${resourceNeighborhoodId}`,
    );
  }
}

/** STORE_OWNER faqat o'z do'koni ustidan amal qila oladi. */
export function assertStoreScope(auth: AuthContext, resourceStoreId: string): void {
  if (auth.activeRole.role === RoleName.ADMIN) return;

  if (auth.activeRole.role === RoleName.STORE_OWNER) {
    if (auth.activeRole.storeId !== resourceStoreId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Bu do\'konga kirish huquqingiz yo\'q',
        `user=${auth.userId} do'koni=${auth.activeRole.storeId}, so'ralgan=${resourceStoreId}`,
      );
    }
    return;
  }

  throw AppError.forbidden(
    ErrorCode.OUT_OF_SCOPE,
    'Bu do\'konga kirish huquqingiz yo\'q',
    `rol="${auth.activeRole.role}" do'kon qamroviga ega emas`,
  );
}

/** COURIER faqat o'ziga tayinlangan buyurtma ustidan amal qila oladi. */
export function assertCourierScope(auth: AuthContext, resourceCourierId: string | null): void {
  if (auth.activeRole.role === RoleName.ADMIN) return;

  if (auth.activeRole.role === RoleName.COURIER) {
    if (!resourceCourierId || auth.activeRole.courierId !== resourceCourierId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Bu buyurtma sizga tayinlanmagan',
        `user=${auth.userId} kuryer=${auth.activeRole.courierId}, resurs kuryeri=${resourceCourierId}`,
      );
    }
    return;
  }

  throw AppError.forbidden(
    ErrorCode.OUT_OF_SCOPE,
    'Bu resursga kirish huquqingiz yo\'q',
    `rol="${auth.activeRole.role}" kuryer qamroviga ega emas`,
  );
}

/** CUSTOMER faqat o'z buyurtmasi ustidan amal qila oladi. */
export function assertOwnership(auth: AuthContext, resourceOwnerUserId: string): void {
  if (auth.userId !== resourceOwnerUserId) {
    throw AppError.forbidden(
      ErrorCode.OUT_OF_SCOPE,
      'Bu resursga kirish huquqingiz yo\'q',
      `user=${auth.userId}, resurs egasi=${resourceOwnerUserId}`,
    );
  }
}

/**
 * Ro'yxat so'rovlari uchun majburiy mahalla filtri.
 *
 * Bu — "shubhali holatda cheklash" naqshi: SUPER_ADMIN uchun har doim
 * `neighborhoodId` qaytaradi, shuning uchun repository'da filtr qo'yishni
 * unutib bo'lmaydi. ADMIN uchun `undefined` (filtr yo'q).
 *
 * Ishlatilishi:
 *   const where = { ...buildNeighborhoodFilter(auth), status: 'ACTIVE' };
 */
export function buildNeighborhoodFilter(
  auth: AuthContext,
): { neighborhoodId: string } | Record<string, never> {
  if (auth.activeRole.role === RoleName.ADMIN) {
    return {};
  }

  const neighborhoodId = auth.activeRole.neighborhoodId;
  if (!neighborhoodId) {
    throw AppError.forbidden(
      ErrorCode.OUT_OF_SCOPE,
      'Rolingiz mahallaga bog\'lanmagan',
      `user=${auth.userId} rol="${auth.activeRole.role}" da neighborhoodId yo'q`,
    );
  }

  return { neighborhoodId };
}
