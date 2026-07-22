import { describe, it, expect, vi } from 'vitest';
import { ShiftReminderJob, getTashkentTime } from '../src/modules/orders/shift-reminder.job';

function buildJob() {
  const prisma: any = {
    store: {
      findMany: vi.fn(),
    },
    courier: {
      findMany: vi.fn(),
    },
    userRole: {
      findFirst: vi.fn().mockResolvedValue({ user: { telegramId: 888n } }),
    },
  };

  const redis: any = {
    set: vi.fn().mockResolvedValue('OK'),
  };

  const logger: any = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const telegramBot: any = { sendMessage: vi.fn().mockResolvedValue(true) };

  const job = new ShiftReminderJob(prisma, redis, logger, telegramBot);
  return { job, prisma, redis, telegramBot };
}

describe('ShiftReminderJob', () => {
  it('Toshkent vaqtini UTC+5 bo yicha to g ri hisoblaydi', () => {
    // 2026-07-23T03:30:00.000Z -> Toshkentda 08:30 (UTC+5)
    const utcDate = new Date('2026-07-23T03:30:00.000Z');
    const { hour, dateStr } = getTashkentTime(utcDate);

    expect(hour).toBe(8);
    expect(dateStr).toBe('2026-07-23');
  });

  it('ertalab (08:30 UTC+5) yopiq do\'kon va oflayn kuryerlarga eslatma yuboradi', async () => {
    const { job, prisma, telegramBot } = buildJob();
    const morningDate = new Date('2026-07-23T03:30:00.000Z'); // 08:30 Toshkent vaqti

    prisma.store.findMany.mockResolvedValueOnce([{ id: 'store-1', name: 'Baraka Market' }]);
    prisma.courier.findMany.mockResolvedValueOnce([{ id: 'courier-1', fullName: 'Alijon' }]);

    const sent = await job.tick(morningDate);

    expect(sent).toBe(2);
    expect(telegramBot.sendMessage).toHaveBeenCalledTimes(2);
    expect(telegramBot.sendMessage).toHaveBeenNthCalledWith(
      1,
      888,
      expect.stringContaining('Baraka Market'),
    );
    expect(telegramBot.sendMessage).toHaveBeenNthCalledWith(
      2,
      888,
      expect.stringContaining('Alijon'),
    );
  });

  it('kechqurun (21:30 UTC+5) ochiq do\'kon va onlayn kuryerlarga eslatma yuboradi', async () => {
    const { job, prisma, telegramBot } = buildJob();
    const eveningDate = new Date('2026-07-23T16:30:00.000Z'); // 21:30 Toshkent vaqti

    prisma.store.findMany.mockResolvedValueOnce([{ id: 'store-2', name: 'Qo\'rg me on Oziq-ovqat' }]);
    prisma.courier.findMany.mockResolvedValueOnce([{ id: 'courier-2', fullName: 'Valijon' }]);

    const sent = await job.tick(eveningDate);

    expect(sent).toBe(2);
    expect(telegramBot.sendMessage).toHaveBeenCalledTimes(2);
    expect(telegramBot.sendMessage).toHaveBeenNthCalledWith(
      1,
      888,
      expect.stringContaining('Qo\'rg me on Oziq-ovqat'),
    );
  });

  it('kun o\'rtasida (14:00 UTC+5) eslatma YUBORMAYDI', async () => {
    const { job, prisma, telegramBot } = buildJob();
    const noonDate = new Date('2026-07-23T09:00:00.000Z'); // 14:00 Toshkent vaqti

    const sent = await job.tick(noonDate);

    expect(sent).toBe(0);
    expect(prisma.store.findMany).not.toHaveBeenCalled();
    expect(telegramBot.sendMessage).not.toHaveBeenCalled();
  });
});
