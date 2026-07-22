import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { FastifyBaseLogger } from 'fastify';
import { TelegramBotService } from '../telegram-bot/telegram-bot.service';

const LOCK_KEY = 'job:shift-reminder:lock';
const LOCK_TTL_SECONDS = 55;
const INTERVAL_MS = 15 * 60 * 1000; // Har 15 daqiqada
const REMINDER_KEY_TTL_SECONDS = 24 * 60 * 60; // 24 soat

export function getTashkentTime(now = new Date()): { hour: number; dateStr: string } {
  // O'zbekiston UTC+5 (5 * 3600 * 1000 ms)
  const tashkentTime = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  const year = tashkentTime.getUTCFullYear();
  const month = String(tashkentTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(tashkentTime.getUTCDate()).padStart(2, '0');
  const hour = tashkentTime.getUTCHours();
  const dateStr = `${year}-${month}-${day}`;
  return { hour, dateStr };
}

export class ShiftReminderJob {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: Redis,
    private readonly logger: FastifyBaseLogger,
    private readonly telegramBot: TelegramBotService,
  ) {}

  start(): void {
    if (this.timer) return;

    this.timer = setInterval(() => {
      void this.tick();
    }, INTERVAL_MS);

    this.timer.unref();
    this.logger.info({ intervalMs: INTERVAL_MS }, 'Smena eslatma vazifasi ishga tushdi (UTC+5)');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async tick(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    try {
      const acquired = await this.acquireLock();
      if (!acquired) return 0;

      const { hour, dateStr } = getTashkentTime(now);

      let sentCount = 0;

      // 1. Ertalabki eslatma: 08:00 - 09:59 (O'zbekiston vaqti)
      if (hour >= 8 && hour <= 9) {
        sentCount += await this.remindMorningShift(dateStr);
      }

      // 2. Kechki eslatma: 21:00 - 22:59 (O'zbekiston vaqti)
      if (hour >= 21 && hour <= 22) {
        sentCount += await this.remindEveningShift(dateStr);
      }

      return sentCount;
    } catch (error) {
      this.logger.error({ err: error }, 'Smena eslatma vazifasida xato');
      return 0;
    } finally {
      this.running = false;
    }
  }

  private async acquireLock(): Promise<boolean> {
    try {
      const result = await this.redis.set(LOCK_KEY, '1', 'EX', LOCK_TTL_SECONDS, 'NX');
      return result === 'OK';
    } catch {
      return true;
    }
  }

  private async remindMorningShift(dateStr: string): Promise<number> {
    let sent = 0;

    // A) Ishni boshlamagan do'konlar (isOpen = false)
    const closedStores = await this.prisma.store.findMany({
      where: { status: 'ACTIVE', isOpen: false },
      select: { id: true, name: true },
    });

    for (const store of closedStores) {
      const redisKey = `shift:reminder:morning:store:${dateStr}:${store.id}`;
      const allowed = await this.markReminderSent(redisKey);
      if (!allowed) continue;

      const ok = await this.notify(
        { storeId: store.id },
        `☀️ Xayrli tong! "${store.name}" do'koningiz smenasini hali boshlamadingiz. Buyurtmalar qabul qilish uchun botni ochib 'Ishni boshlash' tugmasini bosing.`,
      );
      if (ok) sent += 1;
    }

    // B) Smenani boshlamagan kuryerlar (isOnline = false)
    const offlineCouriers = await this.prisma.courier.findMany({
      where: { status: 'ACTIVE', isOnline: false },
      select: { id: true, fullName: true },
    });

    for (const courier of offlineCouriers) {
      const redisKey = `shift:reminder:morning:courier:${dateStr}:${courier.id}`;
      const allowed = await this.markReminderSent(redisKey);
      if (!allowed) continue;

      const ok = await this.notify(
        { courierId: courier.id },
        `☀️ Xayrli tong, ${courier.fullName}! Kuryerlik smenasini hali boshlamadingiz. Buyurtmalar olish uchun botga kirib 'Ishni boshlash' tugmasini bosing.`,
      );
      if (ok) sent += 1;
    }

    return sent;
  }

  private async remindEveningShift(dateStr: string): Promise<number> {
    let sent = 0;

    // A) Ishni tugatmagan do'konlar (isOpen = true)
    const openStores = await this.prisma.store.findMany({
      where: { status: 'ACTIVE', isOpen: true },
      select: { id: true, name: true },
    });

    for (const store of openStores) {
      const redisKey = `shift:reminder:evening:store:${dateStr}:${store.id}`;
      const allowed = await this.markReminderSent(redisKey);
      if (!allowed) continue;

      const ok = await this.notify(
        { storeId: store.id },
        `🌙 Xayrli kech! Kun tugamoqda. "${store.name}" do'koningiz hali ochiq smenada turibdi. Ishingiz tugagan bo'lsa, 'Ishni tugatish' tugmasini bosib qo'ying.`,
      );
      if (ok) sent += 1;
    }

    // B) Smenani tugatmagan kuryerlar (isOnline = true)
    const onlineCouriers = await this.prisma.courier.findMany({
      where: { status: 'ACTIVE', isOnline: true },
      select: { id: true, fullName: true },
    });

    for (const courier of onlineCouriers) {
      const redisKey = `shift:reminder:evening:courier:${dateStr}:${courier.id}`;
      const allowed = await this.markReminderSent(redisKey);
      if (!allowed) continue;

      const ok = await this.notify(
        { courierId: courier.id },
        `🌙 Xayrli kech, ${courier.fullName}! Kuryerlik smenangiz hali onlayn turibdi. Ishingiz tugagan bo'lsa, 'Ishni tugatish' tugmasini bosib qo'ying.`,
      );
      if (ok) sent += 1;
    }

    return sent;
  }

  private async markReminderSent(key: string): Promise<boolean> {
    try {
      const result = await this.redis.set(key, '1', 'EX', REMINDER_KEY_TTL_SECONDS, 'NX');
      return result === 'OK';
    } catch {
      return true;
    }
  }

  private async notify(
    where: { storeId: string } | { courierId: string },
    text: string,
  ): Promise<boolean> {
    try {
      const userRole = await this.prisma.userRole.findFirst({
        where,
        select: { user: { select: { telegramId: true } } },
      });

      const telegramId = userRole?.user.telegramId;
      if (!telegramId) return false;

      return await this.telegramBot.sendMessage(Number(telegramId), text);
    } catch {
      return false;
    }
  }
}
