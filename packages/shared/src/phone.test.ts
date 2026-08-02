/**
 * Telefon raqami tekshiruvi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test kerak
 *
 *  Tekshiruv qoidasi ko'zga tashlanmaydigan joyda buziladi: kimdir
 *  operator kodlari ro'yxatini "soddalashtirsa" yoki regex'ni
 *  o'zgartirsa, forma baribir ishlaydi — faqat bazaga yana
 *  `+998000000000` kabi raqamlar oqib kira boshlaydi. Bu esa faqat
 *  kuryer qo'ng'iroq qila olmaganda ma'lum bo'ladi.
 *
 *  Shu sababli bu yerda ikki tomon ham tekshiriladi: TO'G'RI raqamlar
 *  o'tishi va SOXTA raqamlar o'tmasligi.
 * ══════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';
import {
  UZ_MOBILE_CODES,
  UZ_PHONE_MESSAGE,
  checkUzPhone,
  isValidUzPhone,
  optionalUzPhoneError,
  uzPhoneError,
} from './phone';
import { phoneNumberSchema } from './schemas/customer.schema';

describe('checkUzPhone — haqiqiy raqamlar', () => {
  it('barcha operator kodlarini qabul qiladi', () => {
    for (const code of UZ_MOBILE_CODES) {
      expect(checkUzPhone(`+998${code}1234567`)).toBeNull();
    }
  });

  it('turli yozilishlarni bir xil tushunadi', () => {
    // Maydonlar `+998 (90) 123-45-67` beradi, admin paneli
    // `+998 90 123 45 67`, Telegram esa "+" siz qaytarishi mumkin.
    expect(isValidUzPhone('+998901234567')).toBe(true);
    expect(isValidUzPhone('+998 90 123 45 67')).toBe(true);
    expect(isValidUzPhone('+998 (90) 123-45-67')).toBe(true);
    expect(isValidUzPhone('998901234567')).toBe(true);
    expect(isValidUzPhone('901234567')).toBe(true);
  });
});

describe('checkUzPhone — rad etiladigan raqamlar', () => {
  it('bo\'sh qiymatni ajratib ko\'rsatadi', () => {
    expect(checkUzPhone('')).toBe('empty');
    expect(checkUzPhone('+998')).toBe('empty');
    expect(checkUzPhone(null)).toBe('empty');
    expect(checkUzPhone(undefined)).toBe('empty');
  });

  it('chala va ortiqcha raqamni rad etadi', () => {
    expect(checkUzPhone('+99890123')).toBe('length');
    expect(checkUzPhone('+9989012345678')).toBe('length');
  });

  it('mavjud bo\'lmagan operator kodini rad etadi', () => {
    // Aynan shu holat ilgari o'tib ketardi.
    expect(checkUzPhone('+998000000000')).toBe('code');
    expect(checkUzPhone('+998111111111')).toBe('code');
    expect(checkUzPhone('+998121234567')).toBe('code');
  });

  it('shahar (statsionar) kodlarini rad etadi', () => {
    // Ilova qo'ng'iroqni faqat mobil raqamga qila oladi.
    expect(checkUzPhone('+998712000000')).toBe('code');
    expect(checkUzPhone('+998621234567')).toBe('code');
  });

  it('kod to\'g\'ri bo\'lsa ham bir xil raqamlar ketma-ketligini rad etadi', () => {
    expect(checkUzPhone('+998900000000')).toBe('repeated');
    expect(checkUzPhone('+998933333333')).toBe('repeated');
  });

  it('takrorlanish tekshiruvi haqiqiy raqamga tegmaydi', () => {
    // Faqat 7 raqamning HAMMASI bir xil bo'lsa rad etiladi.
    expect(checkUzPhone('+998901110000')).toBeNull();
    expect(checkUzPhone('+998990000001')).toBeNull();
  });
});

describe('xato matnlari', () => {
  it('har bir muammo uchun o\'z matnini beradi', () => {
    expect(uzPhoneError('+998901234567')).toBeNull();
    expect(uzPhoneError('')).toBe(UZ_PHONE_MESSAGE.empty);
    expect(uzPhoneError('+99890123')).toBe(UZ_PHONE_MESSAGE.length);
    expect(uzPhoneError('+998111111111')).toBe(UZ_PHONE_MESSAGE.code);
    expect(uzPhoneError('+998900000000')).toBe(UZ_PHONE_MESSAGE.repeated);
  });

  it('ixtiyoriy maydonda bo\'sh qiymat xato emas', () => {
    // Do'kon va kuryer formasida telefon shart emas — maydon
    // ochilishi bilan qizil yozuv chiqmasligi kerak.
    expect(optionalUzPhoneError('')).toBeNull();
    expect(optionalUzPhoneError('+998')).toBeNull();
    // Lekin kiritilgan bo'lsa — to'g'ri bo'lishi shart.
    expect(optionalUzPhoneError('+998111111111')).toBe(UZ_PHONE_MESSAGE.code);
  });
});

describe('phoneNumberSchema — server tomoni', () => {
  it('yagona shaklga keltirib qaytaradi', () => {
    expect(phoneNumberSchema.parse('+998 (90) 123-45-67')).toBe('+998901234567');
    expect(phoneNumberSchema.parse('  998901234567  ')).toBe('+998901234567');
  });

  it('soxta raqamni rad etadi — client tekshiruvini aylanib o\'tish mumkin emas', () => {
    for (const bad of ['+998000000000', '+998111111111', '+998900000000', '+998712000000']) {
      expect(phoneNumberSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('xato matni client\'dagi bilan bir xil', () => {
    const result = phoneNumberSchema.safeParse('+998111111111');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(UZ_PHONE_MESSAGE.code);
    }
  });
});
