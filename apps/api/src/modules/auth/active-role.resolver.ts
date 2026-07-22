import type { CachedIdentity, RoleAssignment } from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * Foydalanuvchining rolini oladi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bitta user — bitta rol
 *
 *  Ilgari bu funksiya `X-Active-Role` header'ini foydalanuvchining
 *  rollari ro'yxati bilan solishtirib, qaysi biri bilan ishlashni hal
 *  qilardi. Endi tanlanadigan narsa yo'q: `UserRole.userId` unique.
 *
 *  Shu bilan birga butun bir hujum yuzasi ham yo'qoldi — client endi
 *  qaysi rol bilan ishlashini umuman TAKLIF QILA OLMAYDI. Rol faqat
 *  DB'dan keladi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * `role` faqat ACTIVE biriktirma bo'lganda to'ldiriladi (qarang:
 * `IdentityService.loadFromDatabase`). SUSPENDED yoki umuman rolsiz
 * foydalanuvchi shu yerda to'xtatiladi.
 */
export function resolveActiveRole(identity: CachedIdentity): RoleAssignment {
  if (!identity.role) {
    // Rol bor, lekin SUSPENDED (super admin bloklagan) — "rolsiz"dan
    // farqli, aniq xabar: kimga murojaat qilishni ko'rsatamiz.
    if (identity.suspended) {
      throw AppError.forbidden(
        ErrorCode.USER_BLOCKED,
        'Siz bloklangansiz. Mahalla administratoriga murojaat qiling.',
        `user=${identity.userId} roli SUSPENDED — bloklangan`,
      );
    }

    throw AppError.forbidden(
      ErrorCode.NO_ACTIVE_ROLE,
      'Sizda faol rol yo\'q. Administrator bilan bog\'laning.',
      `user=${identity.userId} da ACTIVE UserRole yo'q`,
    );
  }

  return identity.role;
}
