/**
 * Ko'rsatish uchun formatlash.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bitta joyda
 *
 *  Ilgari har ekran o'zicha formatlardi: `StatsTab` da
 *  `${n.toLocaleString('uz-UZ')} UZS`, `OrdersTab` da esa xuddi
 *  shunday, lekin oxirida "so'm". Ya'ni bitta panelda bir xil summa
 *  ikki xil ko'rinardi. Telefon raqami esa hech qayerda
 *  formatlanmasdi — `+998901234567` bir bo'lak bo'lib chiqardi.
 *
 *  Bu fayl — yagona manba. Yangi ekran qo'shilganda formatlashni
 *  qaytadan o'ylab o'tirish shart emas.
 * ══════════════════════════════════════════════════════════════════════
 */

/** Standart valyuta belgisi. */
export const CURRENCY_LABEL = "so'm";

/**
 * Raqamlarni uch xonadan guruhlaydi: `1234567` → `1 234 567`.
 *
 * Ajratgich sifatida ODDIY probel emas, uzilmaydigan probel (` `)
 * ishlatiladi — aks holda summa qator oxiriga tushganda "1 234" va
 * "567" ikki qatorga bo'linib ketardi.
 */
export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Matndan faqat raqamlarni qoldiradi. */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Pul summasi — valyutasiz: `"1234567.00"` → `"1 234 567"`.
 *
 * Kiruvchi qiymat odatda `string` (Prisma `Decimal`). Uni `Number` ga
 * aylantirmaymiz: katta summalarda suzuvchi nuqta aniqlikni buzadi.
 * Kasr qismi ATAYLAB tashlanadi — so'mda tiyin ishlatilmaydi.
 */
export function formatMoney(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';

  const raw = String(value).trim();
  const negative = raw.startsWith('-');
  const digits = onlyDigits(raw.split('.')[0] ?? '');

  if (!digits) return '0';

  // Bosh nollarni olib tashlaymiz ("007" → "7"), lekin bitta nol qolsin.
  const normalized = digits.replace(/^0+(?=\d)/, '');

  return `${negative ? '−' : ''}${groupDigits(normalized)}`;
}

/** Pul summasi valyuta bilan: `"1234567.00"` → `"1 234 567 so'm"`. */
export function formatMoneyWithCurrency(
  value: string | number | null | undefined,
  currency: string = CURRENCY_LABEL,
): string {
  const amount = formatMoney(value);
  return currency ? `${amount} ${currency}` : amount;
}

/**
 * O'zbekiston telefon raqami: `+998901234567` → `+998 90 123 45 67`.
 *
 * Kutilgan shakldan farq qilsa (masalan xalqaro raqam yoki chala
 * kiritilgan qiymat), matn O'ZGARTIRILMASDAN qaytariladi. Noto'g'ri
 * bo'laklarga bo'lib ko'rsatishdan ko'ra xom holda ko'rsatgan
 * yaxshiroq — foydalanuvchi hech bo'lmasa nima yozilganini ko'radi.
 */
export function formatPhone(value: string | null | undefined): string {
  if (!value) return '';

  const digits = onlyDigits(value);

  // 998901234567 (12 xona) yoki 901234567 (9 xona).
  const local = digits.length === 12 && digits.startsWith('998') ? digits.slice(3) : digits;

  if (local.length !== 9) return value;

  const operator = local.slice(0, 2);
  const part1 = local.slice(2, 5);
  const part2 = local.slice(5, 7);
  const part3 = local.slice(7, 9);

  return `+998 ${operator} ${part1} ${part2} ${part3}`;
}

/**
 * Telefon maydonida terilayotgan matnni formatlaydi.
 *
 * `formatPhone` dan farqi: bu CHALA qiymat bilan ham ishlaydi, ya'ni
 * har bosilgan raqamdan keyin chaqirish mumkin. Natija har doim
 * `+998 ...` bilan boshlanadi — foydalanuvchi kod terishi shart emas.
 */
export function formatPhoneInput(value: string): string {
  const digits = onlyDigits(value);
  const local = (digits.startsWith('998') ? digits.slice(3) : digits).slice(0, 9);

  if (!local) return '';

  const parts = [local.slice(0, 2), local.slice(2, 5), local.slice(5, 7), local.slice(7, 9)].filter(
    Boolean,
  );

  return `+998 ${parts.join(' ')}`;
}

/**
 * Telefon maydonidan serverga yuboriladigan qiymat: `+998901234567`.
 *
 * Server `phoneNumberSchema` aynan shu shaklni kutadi. Chala kiritilgan
 * bo'lsa bo'sh satr qaytadi — validatsiya buni ushlaydi.
 */
export function normalizePhone(value: string): string {
  const digits = onlyDigits(value);
  const local = digits.startsWith('998') ? digits.slice(3) : digits;

  return local.length === 9 ? `+998${local}` : '';
}

/**
 * Pul maydonida terilayotgan matnni guruhlaydi: `1234567` → `1 234 567`.
 *
 * Bu yerda uzilmaydigan probel EMAS, oddiy probel ishlatiladi: input
 * ichida qator ko'chmaydi, lekin foydalanuvchi matnni nusxalab boshqa
 * joyga qo'yganda uzilmaydigan probel ko'rinmas muammoga aylanardi.
 */
export function formatMoneyInput(value: string): string {
  // Kasr qismi AVVAL kesiladi. Busiz serverdan kelgan `"5000.00"`
  // qiymati maydonda `500 000` bo'lib ko'rinardi — tiyin raqamlari
  // summaning bir qismi sifatida o'qilib ketardi.
  const integerPart = String(value).split('.')[0] ?? '';
  const digits = onlyDigits(integerPart).replace(/^0+(?=\d)/, '');

  return digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : '';
}
