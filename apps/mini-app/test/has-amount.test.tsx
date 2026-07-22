import { describe, it, expect } from 'vitest';
import { hasAmount } from '../src/screens/shared';

/**
 * Summa ko'rsatish qoidasi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Narx telefonda kelishiladi, shuning uchun buyurtmalar summasi
 *  odatda nol bo'ladi va ekranda "0 so'm" ko'rinmasligi kerak.
 *
 *  Ilgari tekshiruv `amount !== '0.00'` edi va u faqat BITTA yozilish
 *  shaklini ushlardi. API `Decimal` ni `"0"` deb qaytarganda esa
 *  taqqoslash o'tib ketib, mijozga ham do'konchiga ham "0 so'm"
 *  ko'rinib qolardi. Shuning uchun bu yerda nolning barcha shakllari
 *  sanab tekshiriladi.
 * ══════════════════════════════════════════════════════════════════════
 */

describe('hasAmount', () => {
  it('nolning HAR QANDAY yozilishini yashiradi', () => {
    for (const zero of ['0', '0.0', '0.00', '00', '0.000']) {
      expect(hasAmount(zero), zero).toBe(false);
    }
  });

  it('summa yo\'q bo\'lganda ham yashiradi', () => {
    expect(hasAmount(null)).toBe(false);
    expect(hasAmount(undefined)).toBe(false);
    expect(hasAmount('')).toBe(false);
  });

  it('haqiqiy summani KO\'RSATADI', () => {
    for (const amount of ['1', '0.01', '15000', '15000.50']) {
      expect(hasAmount(amount), amount).toBe(true);
    }
  });
});
