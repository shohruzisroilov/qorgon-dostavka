/**
 * O'zbekiston telefon raqamini TEKSHIRISH.
 *
 * Formatlash `format.ts` da — bu yerda faqat "raqam haqiqiymi?" savoli.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega shakl tekshiruvi yetarli emas
 *
 *  Ilgari yagona talab `+998` va 9 ta raqam edi. Ya'ni `+998000000000`
 *  ham, `+998111111111` ham bemalol o'tardi. Bunday raqam bazaga
 *  tushsa ziyoni katta: kuryer mijozga qo'ng'iroq qila olmaydi, do'kon
 *  buyurtmani aniqlashtira olmaydi — butun oqim TELEFON ustiga qurilgan.
 *
 *  Shuning uchun ikkita qo'shimcha shart:
 *    1. Operator kodi ro'yxatda bo'lishi (`00`, `11`, `12` — yo'q);
 *    2. Koddan keyingi 7 raqam bir xil bo'lmasligi (`90 000 00 00`).
 *
 *  Ikkinchi shart ataylab tor: faqat AYNI raqam ketma-ket takrorlansa
 *  rad etadi. Undan kengroq "soxtaga o'xshash" qoidalar (o'sish
 *  tartibi, juftlik va h.k.) haqiqiy raqamlarni ham to'sib qo'yardi.
 *
 *  DIQQAT — bu tekshiruv TERISHGA to'sqinlik qilmaydi. Foydalanuvchi
 *  xohlagan raqamini tera oladi, xato esa maydon tagida matn bo'lib
 *  chiqadi. Terilayotgan raqamni jimgina "tuzatib" turish odamni
 *  chalg'itardi: nima yozganini ko'rmay qolardi.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Mobil operator kodlari — `+998` dan keyingi ikki raqam.
 *
 * FAQAT MOBIL: shahar (statsionar) kodlari ataylab yo'q. Mahalla
 * do'koni, kuryer va mijoz — hammasi qo'l telefonida, statsionar
 * raqamga esa ilova baribir qo'ng'iroq qila olmaydi.
 *
 * Yangi kod ajratilsa shu ro'yxatga qo'shiladi — boshqa hech qayerda
 * o'zgartirish kerak emas.
 */
export const UZ_MOBILE_CODES: readonly string[] = [
  '90', '91', // Beeline
  '93', '94', // Ucell
  '88', '97', // Mobiuz
  '77', '95', '99', // Uzmobile
  '98', // Perfectum
  '20', '33', // Humans
  '50', '55', '70', '87', '92', // keyinroq ajratilgan kodlar
];

/** Xatoning turi — xabar matnidan ajratilgan, chunki UI'da har xil ko'rsatiladi. */
export type UzPhoneProblem = 'empty' | 'length' | 'code' | 'repeated';

/**
 * Foydalanuvchiga ko'rsatiladigan matnlar.
 *
 * Har biri NIMA QILISH kerakligini aytadi. "Noto'g'ri format" degan
 * xabar foydalanuvchiga hech narsa bermaydi — u raqamini to'g'ri deb
 * biladi va nima kamligini tushunmaydi.
 */
export const UZ_PHONE_MESSAGE: Record<UzPhoneProblem, string> = {
  empty: 'Telefon raqamini kiriting',
  length: "Raqam to'liq emas — +998 dan keyin 9 ta raqam bo'lishi kerak",
  code: "Operator kodi noto'g'ri. Masalan: 90, 91, 93, 94, 97, 99",
  repeated: "To'g'ri telefon raqam kiriting",
};

/**
 * Har qanday kiritishdan 9 xonali mahalliy qismni ajratadi.
 *
 * `+998 (90) 123-45-67`, `998901234567`, `901234567` — uchalasi ham
 * `901234567` beradi. Mamlakat kodi ixtiyoriy: maydonlar uni o'zi
 * qo'shadi, lekin nusxa-ko'chirilgan raqamda bo'lmasligi mumkin.
 */
function localDigits(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('998') ? digits.slice(3) : digits;
}

/**
 * Raqamda qanday muammo borligini qaytaradi, muammo bo'lmasa `null`.
 *
 * Bo'sh qiymat `'empty'` deb belgilanadi — MAJBURIY emas. Telefon
 * ixtiyoriy bo'lgan joyda (do'kon, kuryer formasi) chaqiruvchi tomon
 * bo'sh qiymatni o'zi o'tkazib yuboradi.
 */
export function checkUzPhone(value: string | null | undefined): UzPhoneProblem | null {
  const local = localDigits(value ?? '');

  if (local.length === 0) return 'empty';
  if (local.length !== 9) return 'length';
  if (!UZ_MOBILE_CODES.includes(local.slice(0, 2))) return 'code';
  // Koddan keyingi 7 raqamning hammasi bir xil: `90 000 00 00`.
  if (/^(\d)\1{6}$/.test(local.slice(2))) return 'repeated';

  return null;
}

/** Raqam har jihatdan yaroqlimi. */
export function isValidUzPhone(value: string | null | undefined): boolean {
  return checkUzPhone(value) === null;
}

/** Ekranga chiqadigan xato matni, xato bo'lmasa `null`. */
export function uzPhoneError(value: string | null | undefined): string | null {
  const problem = checkUzPhone(value);
  return problem ? UZ_PHONE_MESSAGE[problem] : null;
}

/**
 * IXTIYORIY maydon uchun xato matni: bo'sh qoldirish xato EMAS.
 *
 * Do'kon va kuryer formalarida telefon shart emas, lekin kiritilgan
 * bo'lsa — to'g'ri bo'lishi kerak.
 */
export function optionalUzPhoneError(value: string | null | undefined): string | null {
  const problem = checkUzPhone(value);
  return problem && problem !== 'empty' ? UZ_PHONE_MESSAGE[problem] : null;
}
