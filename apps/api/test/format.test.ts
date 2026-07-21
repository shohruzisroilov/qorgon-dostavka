import { describe, it, expect } from 'vitest';
import {
  formatMoney,
  formatMoneyWithCurrency,
  formatMoneyInput,
  formatPhone,
  formatPhoneInput,
  normalizePhone,
} from '@qorgon/shared';

/**
 * Ko'rsatish formatlagichlari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Bu funksiyalar butun admin panel va Mini App bo'ylab ishlatiladi.
 *  Ular jimgina buziladigan turdagi kod: `formatMoney` kasr qismini
 *  noto'g'ri kessa yoki `normalizePhone` chala raqamni "to'g'ri" deb
 *  qaytarsa, xato faqat foydalanuvchi noto'g'ri summa yoki raqam
 *  ko'rganda bilinadi.
 *
 *  Testlar `@qorgon/shared` PAKETI orqali import qilinadi (nisbiy yo'l
 *  bilan emas) — shunda paket eksportlari ham tekshiriladi.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Uzilmaydigan probel (U+00A0).
 *
 * KO'RSATISH formatlagichlari (`formatMoney`, `formatPhone`) aynan shuni
 * ishlatadi: oddiy probel bo'lsa, summa qator oxiriga tushganda
 * "1 234" va "567" ikki qatorga bo'linib ketardi.
 *
 * KIRITISH formatlagichlari (`formatMoneyInput`, `formatPhoneInput`) esa
 * oddiy probel ishlatadi — input ichida qator ko'chmaydi, lekin
 * foydalanuvchi qiymatni nusxalab boshqa joyga qo'yganda uzilmaydigan
 * probel ko'rinmas muammoga aylanardi.
 *
 * Bu farq ko'zga tashlanmaydi, shuning uchun testda ATAYLAB aniq
 * yozilgan.
 */
const NB = '\u00A0';

describe('formatMoney', () => {
  it('uch xonadan guruhlaydi va tiyinni tashlaydi', () => {
    expect(formatMoney('1234567.00')).toBe(`1${NB}234${NB}567`);
    expect(formatMoney('999')).toBe('999');
    expect(formatMoney(1000)).toBe(`1${NB}000`);
  });

  it('bo\'sh va noaniq qiymatlarda "0" qaytaradi', () => {
    // Backend balansi hali yaratilmagan bo'lsa `null` keladi — ekranda
    // "0" ko'rinishi kerak, "null" yoki "NaN" emas.
    expect(formatMoney(null)).toBe('0');
    expect(formatMoney(undefined)).toBe('0');
    expect(formatMoney('')).toBe('0');
    expect(formatMoney('abc')).toBe('0');
  });

  it('manfiy summani minus bilan ko\'rsatadi', () => {
    expect(formatMoney('-50000.00')).toBe(`−50${NB}000`);
  });

  it('bosh nollarni olib tashlaydi', () => {
    expect(formatMoney('007')).toBe('7');
    expect(formatMoney('0')).toBe('0');
  });

  it('valyuta bilan', () => {
    // Valyutadan oldingi ajratgich ham UZILMAYDIGAN: "1 234 567" va
    // "so'm" turli qatorlarga tushib qolmasin.
    expect(formatMoneyWithCurrency('1234567')).toBe(`1${NB}234${NB}567${NB}so'm`);
    // Bo'sh valyuta — faqat summa (balans ro'yxatida takrorlanmasin).
    expect(formatMoneyWithCurrency('5000', '')).toBe(`5${NB}000`);
  });
});

describe('formatPhone', () => {
  it('O\'zbekiston raqamini bo\'laklarga ajratadi', () => {
    expect(formatPhone('+998901234567')).toBe(`+998${NB}90${NB}123${NB}45${NB}67`);
    // Kod'siz saqlangan eski yozuvlar ham to'g'ri chiqsin.
    expect(formatPhone('901234567')).toBe(`+998${NB}90${NB}123${NB}45${NB}67`);
  });

  it('kutilmagan shaklni O\'ZGARTIRMAY qaytaradi', () => {
    // Noto'g'ri bo'laklarga bo'lib ko'rsatgandan ko'ra xom holda
    // ko'rsatgan yaxshiroq — foydalanuvchi nima yozilganini ko'rsin.
    expect(formatPhone('+15550001111')).toBe('+15550001111');
    expect(formatPhone('12345')).toBe('12345');
  });

  it('bo\'sh qiymatda bo\'sh satr', () => {
    expect(formatPhone(null)).toBe('');
    expect(formatPhone(undefined)).toBe('');
  });
});

describe('formatPhoneInput — terilayotgan paytda', () => {
  it('chala qiymat bilan ham ishlaydi', () => {
    expect(formatPhoneInput('9')).toBe('+998 9');
    expect(formatPhoneInput('9012')).toBe('+998 90 12');
    expect(formatPhoneInput('901234567')).toBe('+998 90 123 45 67');
  });

  it('foydalanuvchi kod terib yuborsa takrorlamaydi', () => {
    expect(formatPhoneInput('998901234567')).toBe('+998 90 123 45 67');
    expect(formatPhoneInput('+998 90 123 45 67')).toBe('+998 90 123 45 67');
  });

  it('9 xonadan ortig\'ini qabul qilmaydi', () => {
    expect(formatPhoneInput('90123456789999')).toBe('+998 90 123 45 67');
  });

  it('bo\'sh kiritmada bo\'sh qoladi', () => {
    // Busiz maydonni tozalab bo'lmasdi: har o'chirishda "+998" qaytib
    // paydo bo'lardi.
    expect(formatPhoneInput('')).toBe('');
  });
});

describe('normalizePhone — serverga yuboriladigan shakl', () => {
  it('to\'liq raqamni `+998XXXXXXXXX` ga keltiradi', () => {
    expect(normalizePhone('+998 90 123 45 67')).toBe('+998901234567');
    expect(normalizePhone('901234567')).toBe('+998901234567');
  });

  it('chala raqamda bo\'sh satr qaytaradi', () => {
    // Server sxemasi buni ushlaydi; bu yerda "yarim raqam"ni to'g'ri
    // deb yubormaslik muhim.
    expect(normalizePhone('9012')).toBe('');
    expect(normalizePhone('')).toBe('');
  });
});

describe('formatMoneyInput', () => {
  it('ODDIY probel ishlatadi (ko\'rsatish formatidan farqli)', () => {
    expect(formatMoneyInput('1234567')).not.toContain(NB);
    expect(formatMoney('1234567')).toContain(NB);
  });

  it('terilayotgan raqamni guruhlaydi', () => {
    expect(formatMoneyInput('1234567')).toBe('1 234 567');
    expect(formatMoneyInput('0001234')).toBe('1 234');
  });

  it('raqam bo\'lmagan belgilarni tashlaydi', () => {
    expect(formatMoneyInput('12a34')).toBe('1 234');
    expect(formatMoneyInput('')).toBe('');
  });

  it('serverdan kelgan Decimal qiymatini to\'g\'ri o\'qiydi', () => {
    // REGRESSIYA: kasr qismi kesilmasa, `"5000.00"` maydonda
    // `500 000` bo'lib ko'rinardi — ya'ni tarif yuz barobar oshib
    // ketgandek tuyulardi.
    expect(formatMoneyInput('5000.00')).toBe('5 000');
    expect(formatMoneyInput('1234567.50')).toBe('1 234 567');
  });
});
