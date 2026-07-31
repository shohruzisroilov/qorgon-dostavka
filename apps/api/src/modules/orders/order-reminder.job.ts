import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { FastifyBaseLogger } from 'fastify';
import { OrderStatus } from '@qorgon/types';
import { TelegramBotService } from '../telegram-bot/telegram-bot.service';

/**
 * Javobsiz buyurtma/taklif haqida Telegram orqali TAKRORLAB eslatadi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega kerak
 *
 *  Yaratilganda push bitta marta ketadi (`order.service.ts`), lekin
 *  do'konchi yoki kuryer o'sha payt ekranga qaramagan bo'lishi mumkin.
 *  Mini App ochiq bo'lsa `useOrderAlertLoop` ovozni takrorlaydi —
 *  lekin ilova YOPIQ bo'lsa, hech narsa uni "uyg'otolmaydi". Eng
 *  yaqin yechim: buyurtma hal bo'lmaguncha Telegram push'ni har
 *  daqiqada qayta yuborish — har safar Telegram o'zining bildirish-
 *  noma tovushi/tebranishini chiqaradi (agar yoqilgan bo'lsa).
 *
 *  Cheklov CHEGARASIZ EMAS: do'kon tomonida buyurtmaning o'zi
 *  `ORDER_CONFIRM_TIMEOUT_MINUTES` dan keyin avtomatik bekor bo'ladi
 *  (`OrderExpiryJob`), shuning uchun eslatma soni tabiiy ravishda
 *  chegaralanadi. Kuryer taklifida bunday avtomatik muddat yo'q —
 *  do'konchi qo'lda bekor qiladi — shuning uchun u yerda qat'iy
 *  hisoblagich (`COURIER_REMINDER_CAP`) bilan cheklanadi.
 * ══════════════════════════════════════════════════════════════════════
 */

const LOCK_KEY = 'job:order-reminder:lock';
const LOCK_TTL_SECONDS = 55;
const INTERVAL_MS = 60_000;

/** Xavfsizlik chegarasi — sozlama juda katta qilib qo'yilsa ham cheksiz eslatma ketmasin. */
const STORE_REMINDER_CAP = 20;
/** Kuryer taklifida avtomatik muddat yo'q, shuning uchun qat'iy chegara. */
const COURIER_REMINDER_CAP = 5;
/** Hisoblagich TTL'i — buyurtma bu muddatda albatta hal bo'ladi. */
const REMINDER_COUNTER_TTL_SECONDS = 60 * 60;

export class OrderReminderJob {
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
    this.logger.info({ intervalMs: INTERVAL_MS }, 'Buyurtma eslatma vazifasi ishga tushdi');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Testda qo'lda chaqirish uchun ochiq. Yuborilgan eslatmalar sonini qaytaradi. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    try {
      const acquired = await this.acquireLock();
      if (!acquired) return 0;

      const storeCount = await this.remindStores();
      const courierCount = await this.remindCouriers();
      return storeCount + courierCount;
    } catch (error) {
      this.logger.error({ err: error }, 'Buyurtma eslatma vazifasida xato');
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
      // `OrderExpiryJob` dagi kabi: Redis ishlamasa qulfsiz davom
      // etamiz — bir nechta instance bo'lsa dublikat eslatma
      // yuborilishi mumkin, lekin bu push tovushi umuman kelmasligidan
      // ancha yaxshi.
      this.logger.warn('Redis qulfi olinmadi (eslatma), qulfsiz davom etilmoqda');
      return true;
    }
  }

  private async remindStores(): Promise<number> {
    const orders = await this.prisma.order.findMany({
      where: { status: OrderStatus.WAITING_FOR_STORE },
      select: { id: true, orderCode: true, storeId: true },
    });

    let sent = 0;
    for (const order of orders) {
      const allowed = await this.allowReminder(`reminder:store:${order.id}`, STORE_REMINDER_CAP);
      if (!allowed) continue;

      const ok = await this.notify(
        { storeId: order.storeId },
        `🚨 *SHOSHILINCH ESLATMA!*\n\nKod: *#${order.orderCode}* buyurtma javobsiz kutmoqda!\n\nDo'konchi, buyurtmani tasdiqlang!`,
        `⚡️ BUYURTMANI QABUL QILISH (#${order.orderCode})`,
      );
      if (ok) sent += 1;
    }
    return sent;
  }

  private async remindCouriers(): Promise<number> {
    const orders = await this.prisma.order.findMany({
      where: { status: OrderStatus.COURIER_ASSIGNED, courierId: { not: null } },
      select: { id: true, orderCode: true, courierId: true, store: { select: { name: true } } },
    });

    let sent = 0;
    for (const order of orders) {
      if (!order.courierId) continue;

      const allowed = await this.allowReminder(`reminder:courier:${order.id}`, COURIER_REMINDER_CAP);
      if (!allowed) continue;

      const ok = await this.notify(
        { courierId: order.courierId },
        `🚨 *SHOSHILINCH ESLATMA!*\n\n"${order.store.name}" do'konidan taklif javobsiz (*#${order.orderCode}*).`,
        `⚡️ TAKLIFNI QABUL QILISH (#${order.orderCode})`,
      );
      if (ok) sent += 1;
    }
    return sent;
  }

  private async allowReminder(key: string, cap: number): Promise<boolean> {
    try {
      const count = await this.redis.incr(key);
      if (count === 1) {
        await this.redis.expire(key, REMINDER_COUNTER_TTL_SECONDS);
      }
      return count <= cap;
    } catch {
      return true;
    }
  }

  private async notify(
    where: { storeId: string } | { courierId: string },
    text: string,
    buttonText?: string,
  ): Promise<boolean> {
    try {
      const userRole = await this.prisma.userRole.findFirst({
        where,
        select: { user: { select: { telegramId: true } } },
      });

      const telegramId = userRole?.user.telegramId;
      if (!telegramId) return false;

      return await this.telegramBot.sendOrderAudioAlert(Number(telegramId), text, buttonText);
    } catch {
      return false;
    }
  }
}
