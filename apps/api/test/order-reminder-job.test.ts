import { describe, it, expect, vi } from 'vitest';
import { OrderReminderJob } from '../src/modules/orders/order-reminder.job';

/**
 * Javobsiz buyurtma/taklif haqida takrorlanuvchi Telegram eslatma.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Ovoz faqat Mini App OCHIQ bo'lganda ishlaydi (`useOrderAlertLoop`).
 *  Ilova yopiq bo'lsa, buni Telegram push'ni TAKRORLAB yuborish
 *  kompensatsiya qiladi. Ikkita qoida ayniqsa muhim:
 *
 *    1. Kuryer taklifida CHEGARA bor (`COURIER_REMINDER_CAP`) — bu
 *       yerda avtomatik muddat yo'q, shuning uchun cheksiz eslatma
 *       ketishi (spam) mumkin edi.
 *    2. Redis qulfini boshqa instance ushlab tursa, bu tick HECH
 *       NARSA qilmasligi kerak — aks holda ko'p nusxali serverda
 *       bitta buyurtmaga bir necha marta eslatma ketardi.
 * ══════════════════════════════════════════════════════════════════════
 */

function buildJob(overrides: { redisIncr?: (key: string) => Promise<number> } = {}) {
  const prisma: any = {
    order: {
      findMany: vi.fn(),
    },
    userRole: {
      findFirst: vi.fn().mockResolvedValue({ user: { telegramId: 777n } }),
    },
  };

  const incrCounts = new Map<string, number>();
  const redis: any = {
    set: vi.fn().mockResolvedValue('OK'), // qulf har doim olinadi
    incr: vi.fn().mockImplementation(async (key: string) => {
      if (overrides.redisIncr) return overrides.redisIncr(key);
      const next = (incrCounts.get(key) ?? 0) + 1;
      incrCounts.set(key, next);
      return next;
    }),
    expire: vi.fn().mockResolvedValue(1),
  };

  const logger: any = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  // Metod nomi `notify` chaqiradigani bilan AYNAN mos bo'lishi shart.
  // Ilgari bu yerda `sendMessage` edi; job `sendOrderAudioAlert` ga
  // o'tganda "chaqirilmadi" deb tekshiradigan testlar jimgina
  // o'taverdi, chunki `sendMessage` haqiqatan chaqirilmasdi.
  const telegramBot: any = { sendOrderAudioAlert: vi.fn().mockResolvedValue(true) };

  const job = new OrderReminderJob(prisma, redis, logger, telegramBot);
  return { job, prisma, redis, telegramBot };
}

/** Yozib olingan chaqiruvdan chat id va matnni oladi. */
function alertAt(bot: any, index = 0): { chatId: number; text: string } {
  const call = bot.sendOrderAudioAlert.mock.calls[index];
  if (!call) throw new Error(`sendOrderAudioAlert #${index} chaqirilmadi`);
  return { chatId: call[0], text: call[1] };
}

describe('OrderReminderJob', () => {
  it('javob kutayotgan do\'kon buyurtmasiga eslatma yuboradi', async () => {
    const { job, prisma, telegramBot } = buildJob();
    prisma.order.findMany
      .mockResolvedValueOnce([{ id: 'o1', orderCode: '111', storeId: 'store-1' }]) // stores
      .mockResolvedValueOnce([]); // couriers

    const sent = await job.tick();

    expect(sent).toBe(1);
    expect(prisma.userRole.findFirst).toHaveBeenCalledWith({
      where: { storeId: 'store-1' },
      select: { user: { select: { telegramId: true } } },
    });
    const { chatId, text } = alertAt(telegramBot);
    expect(chatId).toBe(777);
    expect(text).toContain('111');
  });

  it('javob kutayotgan kuryer taklifiga eslatma yuboradi', async () => {
    const { job, prisma, telegramBot } = buildJob();
    prisma.order.findMany
      .mockResolvedValueOnce([]) // stores
      .mockResolvedValueOnce([
        { id: 'o2', orderCode: '222', courierId: 'courier-1', store: { name: 'Oybek market' } },
      ]);

    const sent = await job.tick();

    expect(sent).toBe(1);
    expect(prisma.userRole.findFirst).toHaveBeenCalledWith({
      where: { courierId: 'courier-1' },
      select: { user: { select: { telegramId: true } } },
    });
    const { chatId, text } = alertAt(telegramBot);
    expect(chatId).toBe(777);
    expect(text).toContain('Oybek market');
  });

  it('kuryer taklifi 5-eslatmadan keyin TO\'XTAYDI (spam emas)', async () => {
    const { job, prisma, telegramBot } = buildJob();
    const order = { id: 'o3', orderCode: '333', courierId: 'courier-1', store: { name: 'X' } };

    for (let i = 0; i < 7; i += 1) {
      prisma.order.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([order]);
      await job.tick();
    }

    // 5 marta ruxsat, 6- va 7-chi to'xtatiladi.
    expect(telegramBot.sendOrderAudioAlert).toHaveBeenCalledTimes(5);
  });

  it('boshqa instance qulfni ushlagan bo\'lsa — HECH NARSA qilmaydi', async () => {
    const { job, prisma, redis, telegramBot } = buildJob();
    redis.set.mockResolvedValue(null); // qulf band

    const sent = await job.tick();

    expect(sent).toBe(0);
    expect(prisma.order.findMany).not.toHaveBeenCalled();
    expect(telegramBot.sendOrderAudioAlert).not.toHaveBeenCalled();
  });

  it('Redis butunlay ishlamasa ham (throw) tick yiqilmaydi', async () => {
    const { job, prisma, redis } = buildJob();
    redis.set.mockRejectedValue(new Error('ECONNREFUSED'));
    prisma.order.findMany.mockResolvedValue([]);

    await expect(job.tick()).resolves.toBeGreaterThanOrEqual(0);
  });

  it('foydalanuvchida telegramId bo\'lmasa jimgina o\'tkazib yuboradi', async () => {
    const { job, prisma, telegramBot } = buildJob();
    prisma.userRole.findFirst.mockResolvedValue({ user: { telegramId: null } });
    prisma.order.findMany
      .mockResolvedValueOnce([{ id: 'o1', orderCode: '111', storeId: 'store-1' }])
      .mockResolvedValueOnce([]);

    const sent = await job.tick();

    expect(sent).toBe(0);
    expect(telegramBot.sendOrderAudioAlert).not.toHaveBeenCalled();
  });
});
