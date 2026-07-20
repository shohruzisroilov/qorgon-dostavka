import { describe, it, expect } from 'vitest';
import { generateInviteCode, CODE_ENTROPY_BITS } from '../src/modules/invite-codes/code-generator';
import { INVITE_CODE_PATTERN } from '@qorgon/shared';

describe('generateInviteCode', () => {
  it('schema kutgan formatga mos', () => {
    // Generator va Zod schema'sidagi regex bir-biriga MOS bo'lishi shart —
    // aks holda server o'zi yaratgan kodni qabul qilmaydi.
    for (let i = 0; i < 200; i += 1) {
      expect(generateInviteCode()).toMatch(INVITE_CODE_PATTERN);
    }
  });

  it('chalkashadigan belgilarni ishlatmaydi', () => {
    // 0/O va 1/I/L telefon ekranida ajratib bo'lmaydi — kod qo'lda
    // kiritilgani uchun bu foydalanuvchini bloklagan bo'lardi.
    for (let i = 0; i < 500; i += 1) {
      expect(generateInviteCode()).not.toMatch(/[01ILO]/);
    }
  });

  it('yetarli entropiyaga ega', () => {
    // ~39 bit. Rate limit (10/min/sessiya) bilan birga brute-force
    // amaliy jihatdan imkonsiz.
    expect(CODE_ENTROPY_BITS).toBeGreaterThan(35);
  });

  it('takrorlanmaydi (statistik)', () => {
    const codes = new Set(Array.from({ length: 5000 }, () => generateInviteCode()));
    // 30^8 maydonda 5000 ta namuna — to'qnashuv ehtimoli deyarli nol.
    // Agar bu yiqilsa, generator tasodifiy emas (masalan seed qotib qolgan).
    expect(codes.size).toBe(5000);
  });

  it('belgilar taqsimoti bir tekis', () => {
    // `randomInt` o'rniga `% alphabet.length` ishlatilsa, alifboning
    // birinchi belgilari ko'proq chiqadi (modulo bias). Bu test shuni ushlaydi.
    const counts = new Map<string, number>();
    for (let i = 0; i < 20000; i += 1) {
      for (const ch of generateInviteCode()) {
        counts.set(ch, (counts.get(ch) ?? 0) + 1);
      }
    }

    const frequencies = [...counts.values()];
    const expected = (20000 * 8) / counts.size;

    // Har bir belgi kutilgan chastotadan ±25% oralig'ida bo'lishi kerak.
    for (const freq of frequencies) {
      expect(freq).toBeGreaterThan(expected * 0.75);
      expect(freq).toBeLessThan(expected * 1.25);
    }
  });
});
