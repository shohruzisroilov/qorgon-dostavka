import { hash, verify } from '@node-rs/argon2';

/**
 * Parol xeshlash.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega kutubxona, o'z implementatsiyasi emas
 *
 *  Ilgari bu yerda `node:crypto` ustiga qo'lda yozilgan scrypt bor edi:
 *  xesh formatini o'zim tuzgan, parametrlarni o'zim ajratgan, tuz va
 *  taqqoslashni o'zim boshqargan. Ishlagan, lekin bu — kriptografiyani
 *  o'zi yozishning aynan o'zi va bunday kodda xato jimgina yashaydi.
 *
 *  `@node-rs/argon2` — mos yozuvlar Rust implementatsiyasi ustiga
 *  napi-rs bog'lamasi. Oldindan kompilyatsiya qilingan binarlar bilan
 *  keladi, ya'ni o'rnatishda C kompilyatori kerak emas.
 *
 *  Algoritm: **argon2id** — OWASP parol saqlash bo'yicha BIRINCHI
 *  tavsiyasi. Ham xotira-qattiq (GPU hujumiga qarshi), ham yon kanal
 *  hujumlariga chidamli. scrypt OWASP ro'yxatida ikkinchi o'rinda va
 *  faqat argon2 mavjud bo'lmaganda tavsiya etiladi.
 *
 *  Tuz, parametrlar va doimiy vaqtli taqqoslash — hammasi kutubxona
 *  ichida. Xesh standart PHC formatida qaytadi:
 *    $argon2id$v=19$m=19456,t=2,p=1$<tuz>$<xesh>
 *  Parametrlar shu satr ichida bo'lgani uchun kelajakda ularni
 *  oshirsak, eski parollar ham tekshirilaveradi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * DIQQAT: format scrypt davridagidan boshqa. O'tish paytida bazada
 * bitta xesh bor edi (seed yaratadigan bootstrap admin), shuning uchun
 * eski format uchun moslik qatlami QO'SHILMADI. Agar eski xesh qolgan
 * bo'lsa, parolni qayta o'rnatish kerak.
 */

/**
 * OWASP tavsiya qilgan minimal parametrlar (2024):
 * 19 MiB xotira, 2 ta o'tish, 1 parallellik.
 *
 * `algorithm` ATAYLAB berilmagan — `@node-rs/argon2` da sukut bo'yicha
 * argon2id ishlatiladi. Uni oshkor berish uchun `Algorithm` enum'ini
 * import qilish kerak, u esa ambient const enum va `isolatedModules`
 * bilan mos kelmaydi.
 *
 * Sukut qiymatga tayanish xavfsizlik xususiyati bo'lgani uchun u
 * TEST bilan mahkamlangan: `password.test.ts` xesh `$argon2id$` bilan
 * boshlanishini tekshiradi. Kutubxona sukut algoritmini o'zgartirsa,
 * test darhol yiqiladi.
 */
const OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export class PasswordService {
  /** Parolni xeshlaydi. Tuz kutubxona tomonidan tasodifiy tanlanadi. */
  async hash(password: string): Promise<string> {
    return hash(password, OPTIONS);
  }

  /**
   * Parolni xesh bilan solishtiradi.
   *
   * Xesh buzuq bo'lsa `false` qaytaradi, xato TASHLAMAYDI: bu funksiya
   * kirish yo'lida ishlaydi va istisno 500 ga aylanardi — bu esa
   * hujumchiga "bu hisob mavjud, lekin yozuvi buzuq" degan signal.
   */
  async verify(password: string, storedHash: string): Promise<boolean> {
    try {
      return await verify(storedHash, password, OPTIONS);
    } catch {
      return false;
    }
  }
}
