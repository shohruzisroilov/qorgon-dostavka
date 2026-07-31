import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TelegramReachabilityService } from '../src/modules/telegram-bot/telegram-reachability.service';

/**
 * "Push yetib bormayapti" belgisining SAQLANISH qoidalari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu yerda ikkita jimgina buziladigan narsa mahkamlanadi:
 *
 *  1. Vaqt — BIRINCHI muvaffaqiyatsizlikniki. Har urinishda
 *     yangilansa, admin "qachondan beri" degan savolga javob
 *     olmaydi: bir hafta oldin bloklagan do'kon ham "hozirgina"
 *     bo'lib ko'rinardi.
 *
 *  2. Muvaffaqiyatli push har safar DB'ga yozmaydi. Eslatma vazifasi
 *     javobsiz buyurtma uchun HAR DAQIQADA push yuboradi — belgi
 *     allaqachon tozalangan bo'lsa, qiladigan ish yo'q.
 * ══════════════════════════════════════════════════════════════════════
 */

function buildPrisma(firstUpdateCount = 1) {
  const updateMany = vi.fn().mockResolvedValue({ count: firstUpdateCount });
  const prisma = { user: { updateMany } } as any;
  return { prisma, updateMany };
}

/**
 * `n`-chi chaqiruvning argumenti. `noUncheckedIndexedAccess` yoqilgani
 * uchun massiv indeksi `undefined` bo'lishi mumkin — bu yerda esa
 * chaqiruv bo'lgani allaqachon tekshirilgan.
 */
function callArg(fn: ReturnType<typeof vi.fn>, index: number): any {
  const call = fn.mock.calls[index];
  if (!call) throw new Error(`${index}-chaqiruv topilmadi`);
  return call[0];
}

describe('TelegramReachabilityService', () => {
  let service: TelegramReachabilityService;

  describe('markUnreachable', () => {
    it('birinchi marta — vaqt va sabab yoziladi', async () => {
      const { prisma, updateMany } = buildPrisma(1);
      service = new TelegramReachabilityService(prisma);

      await service.markUnreachable(555, 'Forbidden: bot was blocked by the user');

      expect(updateMany).toHaveBeenCalledTimes(1);
      const call = callArg(updateMany, 0);
      // `telegramUnreachableAt: null` sharti — aynan shu "faqat
      // birinchi marta" kafolatini beradi.
      expect(call.where).toEqual({ telegramId: 555n, telegramUnreachableAt: null });
      expect(call.data.telegramUnreachableAt).toBeInstanceOf(Date);
      expect(call.data.telegramUnreachableReason).toBe(
        'Forbidden: bot was blocked by the user',
      );
    });

    it('allaqachon belgilangan bo\'lsa — faqat sabab yangilanadi, vaqt TEGILMAYDI', async () => {
      // Birinchi `updateMany` hech qanday qatorga tegmaydi (count: 0),
      // ya'ni belgi allaqachon turibdi.
      const { prisma, updateMany } = buildPrisma(0);
      service = new TelegramReachabilityService(prisma);

      await service.markUnreachable(555, 'Yangi sabab');

      expect(updateMany).toHaveBeenCalledTimes(2);
      const second = callArg(updateMany, 1);
      expect(second.where).toEqual({ telegramId: 555n });
      expect(second.data).toEqual({ telegramUnreachableReason: 'Yangi sabab' });
      expect(second.data).not.toHaveProperty('telegramUnreachableAt');
    });

    it('juda uzun sababni qirqadi', async () => {
      const { prisma, updateMany } = buildPrisma(1);
      service = new TelegramReachabilityService(prisma);

      await service.markUnreachable(555, 'x'.repeat(1000));

      expect(callArg(updateMany, 0).data.telegramUnreachableReason).toHaveLength(300);
    });
  });

  describe('markReachable', () => {
    beforeEach(() => {
      const { prisma } = buildPrisma(1);
      service = new TelegramReachabilityService(prisma);
    });

    it('faqat belgi TURGAN qatorni tozalaydi', async () => {
      const { prisma, updateMany } = buildPrisma(1);
      service = new TelegramReachabilityService(prisma);

      await service.markReachable(555);

      const call = callArg(updateMany, 0);
      expect(call.where).toEqual({ telegramId: 555n, telegramUnreachableAt: { not: null } });
      expect(call.data).toEqual({
        telegramUnreachableAt: null,
        telegramUnreachableReason: null,
      });
    });

    it('bir xil chat uchun takrorlanmaydi — ortiqcha DB so\'rovi yo\'q', async () => {
      const { prisma, updateMany } = buildPrisma(1);
      service = new TelegramReachabilityService(prisma);

      await service.markReachable(555);
      await service.markReachable(555);
      await service.markReachable(555);

      expect(updateMany).toHaveBeenCalledTimes(1);
    });

    it('blok qaytadan qo\'yilsa, keyingi muvaffaqiyat yana DB\'ga yetadi', async () => {
      // Aks holda: odam bloklaydi → belgi qo'yiladi → blokdan chiqadi →
      // kesh "allaqachon joyida" deb turgani uchun belgi hech qachon
      // tozalanmasdi va admin panelida abadiy osilib qolardi.
      const { prisma, updateMany } = buildPrisma(1);
      service = new TelegramReachabilityService(prisma);

      await service.markReachable(555);
      expect(updateMany).toHaveBeenCalledTimes(1);

      await service.markUnreachable(555, 'bloklandi');
      updateMany.mockClear();

      await service.markReachable(555);
      expect(updateMany).toHaveBeenCalledTimes(1);
    });
  });
});
