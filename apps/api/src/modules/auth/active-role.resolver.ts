import { RoleName, type CachedIdentity, type RoleAssignment } from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * Shu so'rov uchun faol rolni hal qiladi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  BU FUNKSIYA — BUTUN TIZIMDAGI ENG MUHIM XAVFSIZLIK CHEGARASI.
 * ══════════════════════════════════════════════════════════════════════
 *
 * Client `X-Active-Role: ADMIN` yuborishi mumkin — bu shunchaki TAKLIF.
 * Bu yerda taklif `identity.roles` (DB'dan yuklangan haqiqiy biriktirmalar)
 * bilan solishtiriladi. Ro'yxatda bo'lmasa — 403. Ya'ni header orqali
 * huquq olish MUMKIN EMAS: header faqat allaqachon mavjud rollar orasidan
 * tanlaydi.
 *
 * Hal qilish tartibi:
 *   1. X-Active-Role header (agar berilgan bo'lsa) — egalik tekshiruvi bilan
 *   2. User.activeUserRoleId — DB'dagi doimiy tanlov
 *   3. CUSTOMER — yagona xavfsiz default (eng kam huquqli rol)
 */
export function resolveActiveRole(
  identity: CachedIdentity,
  requestedRole?: string,
): RoleAssignment {
  if (identity.roles.length === 0) {
    throw AppError.forbidden(
      ErrorCode.NO_ACTIVE_ROLE,
      'Sizda faol rol yo\'q. Administrator bilan bog\'laning.',
      `user=${identity.userId} da ACTIVE UserRole yo'q`,
    );
  }

  // ── 1. Client hint'i ────────────────────────────────────────────────
  if (requestedRole) {
    const matching = identity.roles.filter((r) => r.role === requestedRole);

    if (matching.length === 0) {
      // FAIL CLOSED: jimgina boshqa rolga tushib ketmaymiz.
      //
      // Agar bu yerda "unda default rolni beraman" desak, client o'zini
      // ADMIN deb o'ylab ishlashda davom etadi va xato faqat keyinroq,
      // tushunarsiz joyda yuzaga chiqadi. Ochiq 403 — xatoni darhol ko'rsatadi.
      throw AppError.forbidden(
        ErrorCode.ROLE_NOT_ASSIGNED,
        'Bu rol sizga biriktirilmagan',
        `user=${identity.userId} "${requestedRole}" rolini so'radi, mavjud rollar: ` +
          identity.roles.map((r) => r.role).join(','),
      );
    }

    const [onlyMatch] = matching;
    if (matching.length === 1 && onlyMatch) {
      return onlyMatch;
    }

    // Bir xil rol bir nechta mahallada mavjud (masalan ikki mahallada COURIER).
    // Bunday holatda faqat rol nomi yetarli emas — aniq userRoleId kerak.
    // Doimiy tanlov shu ro'yxatga tushsa — o'shani olamiz, aks holda xato.
    const preferred = matching.find((r) => r.userRoleId === identity.defaultUserRoleId);
    if (preferred) return preferred;

    throw AppError.forbidden(
      ErrorCode.ROLE_NOT_ASSIGNED,
      'Bu rol bir nechta mahallada mavjud. POST /auth/roles/switch orqali aniq tanlang.',
      `user=${identity.userId} da "${requestedRole}" roli ${matching.length} marta uchraydi`,
    );
  }

  // ── 2. DB'dagi doimiy tanlov ────────────────────────────────────────
  if (identity.defaultUserRoleId) {
    const stored = identity.roles.find((r) => r.userRoleId === identity.defaultUserRoleId);
    // Topilmasligi normal holat: rol suspend qilingan bo'lsa, u `roles`ga
    // tushmaydi, lekin `activeUserRoleId` hali eski qiymatni ko'rsatib turadi.
    // Bunday holatda pastdagi fallback ishlaydi.
    if (stored) return stored;
  }

  // ── 3. Xavfsiz default ──────────────────────────────────────────────
  const customer = identity.roles.find((r) => r.role === RoleName.CUSTOMER);
  if (customer) return customer;

  // CUSTOMER ham yo'q bo'lsa — birinchi mavjud rolni olamiz. Bu deterministik
  // bo'lishi uchun rollar barqaror tartibda saralanadi.
  const sorted = [...identity.roles].sort((a, b) => a.userRoleId.localeCompare(b.userRoleId));
  const [fallback] = sorted;

  if (!fallback) {
    // Yuqoridagi `roles.length === 0` tekshiruvi buni allaqachon ushlagan,
    // shuning uchun bu yerga yetib kelish mumkin emas. Lekin `!` bilan
    // majburlash o'rniga ochiq xato beramiz — kelajakda yuqoridagi
    // tekshiruv o'zgarsa, bu jimgina `undefined` qaytarmasin.
    throw AppError.forbidden(
      ErrorCode.NO_ACTIVE_ROLE,
      'Sizda faol rol yo\'q. Administrator bilan bog\'laning.',
      `user=${identity.userId} uchun fallback rol topilmadi`,
    );
  }

  return fallback;
}
