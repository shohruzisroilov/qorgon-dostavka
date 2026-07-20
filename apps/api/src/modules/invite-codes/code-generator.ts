import { randomInt } from 'node:crypto';

/**
 * Kod alifbosi — chalkashadigan belgilar OLIB TASHLANGAN:
 *   I, L  → 1 bilan chalkashadi
 *   O     → 0 bilan chalkashadi
 *   0, 1  → yuqoridagilar bilan
 *
 * Kodlar odam tomonidan o'qib, qo'lda kiritiladi (SMS/Telegram orqali
 * yuboriladi), shuning uchun bu muhim: "0" va "O" farqi telefon ekranida
 * ko'rinmasligi mumkin va foydalanuvchi kodni kirita olmaydi.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.replace(/[IL]/g, '');
const CODE_LENGTH = 8;

/**
 * Kriptografik xavfsiz tasodifiy kod.
 *
 * `Math.random()` ATAYLAB ishlatilmagan — u oldindan aytib bo'ladigan
 * PRNG. Hujumchi bir nechta kodni ko'rib, generator holatini tiklab,
 * keyingi kodlarni oldindan hisoblab olishi mumkin. Invite code esa
 * STORE_OWNER/COURIER huquqini beradi — ya'ni bu autentifikatsiya
 * darajasidagi sir.
 *
 * `randomInt` — `crypto` modulidan, bir tekis taqsimlangan (modulo bias yo'q).
 */
export function generateInviteCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

/** Entropiya: 30^8 ≈ 6.5e11. Brute-force rate limit bilan birga amaliy emas. */
export const CODE_ENTROPY_BITS = Math.log2(ALPHABET.length ** CODE_LENGTH);
