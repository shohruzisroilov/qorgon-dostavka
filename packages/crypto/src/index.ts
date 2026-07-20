/**
 * Server tomonidagi kriptografiya.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida paket
 *
 *  Parol xeshini IKKI joy yasaydi: API (`/auth/login`, hisob yaratish)
 *  va seed skripti (birinchi admin). Agar har biri o'z nusxasini
 *  saqlasa, formatlar vaqt o'tib ajralib ketadi va bir tomonda
 *  yaratilgan parol ikkinchisida tekshirilmay qoladi.
 *
 *  `@qorgon/shared` ga qo'yib bo'lmadi: uni brauzer ilovalari import
 *  qiladi, bu paket esa `node:crypto` ga tayanadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export { PasswordService } from './password';
