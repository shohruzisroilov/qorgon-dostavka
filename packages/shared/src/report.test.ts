/**
 * Hisobot yordamchilari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test kerak
 *
 *  CSV eksporti jimgina buziladi: ajratgich yoki ekranlash noto'g'ri
 *  bo'lsa, fayl baribir yuklanadi va faqat Excel'da ochilganda —
 *  odatda admin uni allaqachon kimgadir yuborganidan keyin — hamma
 *  ustun bitta katakka tiqilgani ma'lum bo'ladi.
 *
 *  Davr yorlig'i esa panelning ishonchliligiga bevosita ta'sir qiladi:
 *  "hozirgi holat" va "davr bo'yicha" bloklar shu matn orqali
 *  ajratiladi.
 * ══════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';
import {
  csvPhoneCell,
  describePeriod,
  formatDateTime,
  formatMinutes,
  matchesSearch,
  toCsv,
} from './report';

describe('formatDateTime', () => {
  it('kun.oy.yil soat:daqiqa shaklida beradi', () => {
    // Mahalliy vaqt bo'yicha quriladi — panelda admin o'z soatini ko'radi.
    const date = new Date(2026, 7, 2, 14, 5);
    expect(formatDateTime(date)).toBe('02.08.2026 14:05');
  });

  it('bo\'sh va yaroqsiz qiymatda bo\'sh satr qaytaradi', () => {
    // Grafikda "Yangilangan: Invalid Date" chiqib qolmasligi uchun.
    expect(formatDateTime(null)).toBe('');
    expect(formatDateTime(undefined)).toBe('');
    expect(formatDateTime('shunchaki matn')).toBe('');
  });
});

describe('describePeriod', () => {
  it('chegara yo\'q bo\'lsa — butun davr', () => {
    expect(describePeriod(null)).toBe('Butun davr');
    expect(describePeriod({ from: null, to: null })).toBe('Butun davr');
  });

  it('bir tomonlama chegarani ham tushuntiradi', () => {
    const from = new Date(2026, 0, 1, 9, 0).toISOString();
    expect(describePeriod({ from, to: null })).toBe('01.01.2026 09:00 dan boshlab');
    expect(describePeriod({ from: null, to: from })).toBe('01.01.2026 09:00 gacha');
  });

  it('ikkala chegara berilsa oraliqni ko\'rsatadi', () => {
    const from = new Date(2026, 0, 1, 0, 0).toISOString();
    const to = new Date(2026, 0, 31, 23, 59).toISOString();
    expect(describePeriod({ from, to })).toBe('01.01.2026 00:00 — 31.01.2026 23:59');
  });
});

describe('formatMinutes', () => {
  it('daqiqa va soatni ajratadi', () => {
    expect(formatMinutes(7)).toBe('7 daqiqa');
    expect(formatMinutes(60)).toBe('1 soat');
    expect(formatMinutes(95)).toBe('1 soat 35 daqiqa');
  });

  it('bir daqiqadan kamni yaxlitlamaydi', () => {
    // `0 daqiqa` "juda tez" degan yolg'on taassurot qoldirardi.
    expect(formatMinutes(0.3)).toBe('< 1 daqiqa');
    expect(formatMinutes(0)).toBe('< 1 daqiqa');
  });

  it('o\'lchov yo\'qligini chiziqcha bilan ko\'rsatadi', () => {
    // Ma'lumot yetishmasligi bilan "nol daqiqa" bir narsa emas.
    expect(formatMinutes(null)).toBe('—');
    expect(formatMinutes(undefined)).toBe('—');
  });
});

describe('toCsv', () => {
  it('nuqtali vergul bilan ajratadi', () => {
    // Vergul EMAS: ruscha mintaqa sozlamasidagi Excel vergulli faylni
    // bitta ustunga tiqib qo'yadi.
    const csv = toCsv(['Ism', 'Soni'], [['Alijon', 3]]);
    expect(csv).toBe('Ism;Soni\r\nAlijon;3');
  });

  it('ajratgich, qo\'shtirnoq va qator ko\'chishini ekranlaydi', () => {
    const csv = toCsv(['Izoh'], [['Bir; ikki'], ['U "aytdi"'], ['birinchi\nikkinchi']]);
    expect(csv).toContain('"Bir; ikki"');
    expect(csv).toContain('"U ""aytdi"""');
    expect(csv).toContain('"birinchi\nikkinchi"');
  });

  it('bo\'sh katakchani bo\'sh qoldiradi', () => {
    expect(toCsv(['A', 'B'], [[null, 0]])).toBe('A;B\r\n;0');
  });
});

describe('csvPhoneCell', () => {
  it('raqamni matn sifatida qulflaydi', () => {
    // Usiz Excel `+998901234567` ni songa aylantirib yuboradi.
    expect(csvPhoneCell('+998901234567')).toBe('="+998901234567"');
  });

  it('raqam bo\'lmasa bo\'sh katak', () => {
    expect(csvPhoneCell(null)).toBe('');
    expect(csvPhoneCell('')).toBe('');
  });
});

describe('matchesSearch', () => {
  it('registrga qaramaydi va qismiy moslikni topadi', () => {
    expect(matchesSearch(['Alijon Valiyev'], 'alijon')).toBe(true);
    expect(matchesSearch(['Alijon Valiyev'], 'VALI')).toBe(true);
  });

  it('bir nechta maydondan qidiradi', () => {
    const row = ['Alijon', '+998901234567', 'alijon_uz'];
    expect(matchesSearch(row, '9012')).toBe(true);
    expect(matchesSearch(row, 'alijon_uz')).toBe(true);
    expect(matchesSearch(row, 'topilmaydi')).toBe(false);
  });

  it('bo\'sh so\'rovda hammasini o\'tkazadi', () => {
    expect(matchesSearch(['nima bo\'lmasin'], '')).toBe(true);
    expect(matchesSearch(['nima bo\'lmasin'], '   ')).toBe(true);
  });

  it('bo\'sh maydonlarda yiqilmaydi', () => {
    // Mijozda telefon yoki username bo'lmasligi odatiy hol.
    expect(matchesSearch([null, undefined, 'Alijon'], 'ali')).toBe(true);
  });
});
