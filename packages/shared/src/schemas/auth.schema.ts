import { z } from 'zod';
import { ROLE_NAMES } from '@qorgon/types';

/**
 * initData — Telegram bergan xom query string.
 * Uzunlik cheklovi DoS himoyasi: juda katta string parse qilinishiga yo'l qo'ymaymiz.
 */
export const telegramLoginSchema = z.object({
  initData: z
    .string()
    .min(1, 'initData bo\'sh bo\'lishi mumkin emas')
    .max(4096, 'initData juda uzun'),
});

export type TelegramLoginInput = z.infer<typeof telegramLoginSchema>;

/** Login uchun ruxsat etilgan belgilar — harf, raqam, nuqta, tire, pastki chiziq. */
const USERNAME_PATTERN = /^[a-z0-9._-]+$/;

/**
 * Admin sayti logini.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega login kichik harfga o'giriladi
 *
 *  "Admin" va "admin" bir xil hisob bo'lishi kerak. DB'dagi `username`
 *  unique indeksi harf katta-kichikligini FARQLAYDI, shuning uchun
 *  normalizatsiya bo'lmasa ikkita "bir xil" login yonma-yon tura olardi
 *  va foydalanuvchi qaysi biriga kirayotganini bilmasdi.
 *
 *  Parol esa HECH QACHON o'zgartirilmaydi — trim ham qilinmaydi.
 *  Bo'sh joy parolning bir qismi bo'lishi mumkin.
 * ══════════════════════════════════════════════════════════════════════
 */
export const passwordLoginSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Login kamida 3 belgi')
    .max(64, 'Login juda uzun')
    .regex(USERNAME_PATTERN, 'Login faqat harf, raqam, nuqta, tire va _ dan iborat'),
  password: z
    .string()
    .min(1, 'Parolni kiriting')
    // Yuqori chegara — DoS himoyasi: scrypt uzun parolda ham
    // hisoblaydi, cheksiz kirish so'rovi serverni band qilardi.
    .max(256, 'Parol juda uzun'),
});

export type PasswordLoginInput = z.infer<typeof passwordLoginSchema>;

/**
 * Yangi hisob uchun parol talablari.
 *
 * Faqat uzunlik tekshiriladi — "katta harf, raqam, belgi" majburiyati
 * amalda parolni kuchsizlantiradi: odamlar `Parol123!` kabi taxmin
 * qilinadigan naqshga o'tadi. Uzunlik esa haqiqiy himoya beradi.
 */
export const newPasswordSchema = z
  .string()
  .min(10, 'Parol kamida 10 belgi bo\'lishi kerak')
  .max(256, 'Parol juda uzun');

/** O'z parolini o'zgartirish — eski parol tasdiq sifatida so'raladi. */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Joriy parolni kiriting').max(256),
  newPassword: newPasswordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(32).max(512),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(32).max(512).optional(),
  /** true bo'lsa — barcha qurilmalardagi sessiyalar yopiladi. */
  allDevices: z.boolean().default(false),
});

export type LogoutInput = z.infer<typeof logoutSchema>;

/**
 * Rol almashtirish.
 *
 * DIQQAT: bu yerda `role: RoleName` EMAS, `userRoleId: uuid` qabul qilinadi.
 * Sabab — bitta user bir nechta mahallada bir xil rolga ega bo'lishi mumkin
 * ("Mahalla A'da COURIER" va "Mahalla B'da COURIER"). Faqat rol nomi yuborilsa,
 * server qaysi biriga o'tishni bilmaydi va noto'g'ri mahallani tanlab, scope
 * izolyatsiyasini buzishi mumkin edi.
 */
export const switchRoleSchema = z.object({
  userRoleId: z.string().uuid('userRoleId to\'g\'ri UUID bo\'lishi kerak'),
});

export type SwitchRoleInput = z.infer<typeof switchRoleSchema>;

/**
 * `X-Active-Role` header — so'rov darajasidagi rol tanlovi.
 * Bu faqat TAKLIF; server uni user'ning haqiqiy rollari bilan solishtiradi.
 */
export const activeRoleHeaderSchema = z
  .enum(ROLE_NAMES as [string, ...string[]])
  .optional();
