import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import type { FastifyBaseLogger } from 'fastify';
import { OrderStatus } from '@qorgon/types';
import { RealtimePublisher } from '../websocket/realtime.publisher';
import { ExpoPushService, pushChannel } from '../../shared/services/expo-push.service';
import { ORDER_INCLUDE, toOrderSnapshot } from './order.mapper';

/**
 * Muddati o'tgan buyurtmalarni avtomatik bekor qiladi.
 *
 * Do'kon N daqiqada javob bermasa, buyurtma `AUTO_CANCELLED` bo'ladi —
 * aks holda mijoz cheksiz kutib qolardi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  BIR NECHTA INSTANCE MUAMMOSI
 *
 *  API bir nechta nusxada ishlaydi (horizontal scaling). Har biri o'z
 *  timer'ini yursa, bitta buyurtma bir necha marta qayta ishlanadi va
 *  `OrderStatusHistory` ga dublikat yozuv tushadi.
 *
 *  Yechim: Redis'da qisqa muddatli qulf (`SET NX EX`). Faqat qulfni
 *  olgan instance ishlaydi, qolganlari o'tkazib yuboradi.
 *
 *  Qo'shimcha himoya: `updateMany` sharti (`status = PENDING...`) —
 *  qulf ishlamay qolsa ham, ikkinchi instance 0 qator yangilaydi.
 * ══════════════════════════════════════════════════════════════════════
 */

import { TelegramBotService } from '../telegram-bot/telegram-bot.service';

const LOCK_KEY = 'job:order-expiry:lock';
const LOCK_TTL_SECONDS = 25;
const INTERVAL_MS = 30_000;
/** Bir siklda nechta buyurtma — katta partiya DB'ni uzoq qulflab qo'yadi. */
const BATCH_SIZE = 100;

export class OrderExpiryJob {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: Redis,
    private readonly logger: FastifyBaseLogger,
    private readonly realtime: RealtimePublisher,
    private readonly telegramBot?: TelegramBotService,
  ) {}

  start(): void {
    if (this.timer) return;

    this.timer = setInterval(() => {
      void this.tick();
    }, INTERVAL_MS);

    // `unref` — bu timer Node process'ni tirik ushlab turmasin.
    // Busiz graceful shutdown 30 soniya kutib qolardi.
    this.timer.unref();

    this.logger.info({ intervalMs: INTERVAL_MS }, 'Buyurtma muddati vazifasi ishga tushdi');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Testda qo'lda chaqirish uchun ochiq. */
  async tick(): Promise<number> {
    // Bir sikl hali tugamagan bo'lsa (sekin DB), yangisini boshlamaymiz.
    if (this.running) return 0;
    this.running = true;

    try {
      const acquired = await this.acquireLock();
      if (!acquired) return 0;

      // Taymer tick'i qulfdan QAT'I NAZAR emas, qulf ichida: aks holda
      // har bir instance bir xil tick'ni takrorlab, clientga bir necha
      // nusxa yuborardi.
      await this.broadcastTimerTicks();
      const expiredWaiting = await this.expireOverdueOrders();
      const expiredSearches = await this.expireCourierSearches();
      return expiredWaiting + expiredSearches;
    } catch (error) {
      // Job xatosi serverni yiqitmasligi kerak — keyingi siklda
      // qayta urinadi.
      this.logger.error({ err: error }, 'Buyurtma muddati vazifasida xato');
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
      // Redis ishlamayapti. Qulfsiz davom etamiz — `updateMany` sharti
      // baribir dublikat o'zgarishni oldini oladi, faqat log'da
      // ortiqcha yozuv bo'lishi mumkin.
      this.logger.warn('Redis qulfi olinmadi, qulfsiz davom etilmoqda');
      return true;
    }
  }

  /**
   * Kutayotgan buyurtmalar bo'yicha qolgan vaqtni tarqatadi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  Nega server sanaydi, client emas
   *
   *  Client `expiresAt` ni olib o'zi sanashi mumkin edi — lekin
   *  telefon soati noto'g'ri qo'yilgan bo'lsa (bu juda keng tarqalgan),
   *  do'konchi "2 daqiqa qoldi" deb ko'rgan paytda buyurtma allaqachon
   *  bekor bo'lgan bo'lardi. Server tick'i yagona haqiqat manbai.
   *
   *  Client baribir tick'lar orasida o'zi sanaydi (30 soniya sakrash
   *  xunuk ko'rinadi) — lekin har tick'da server qiymatiga tenglashadi.
   * ══════════════════════════════════════════════════════════════════
   */
  private async broadcastTimerTicks(): Promise<void> {
    const now = new Date();

    const pending = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.WAITING_FOR_STORE,
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        orderCode: true,
        customerId: true,
        storeId: true,
        expiresAt: true,
      },
      take: BATCH_SIZE,
    });

    for (const order of pending) {
      if (!order.expiresAt) continue;

      this.realtime.timerTick({
        id: order.id,
        orderCode: order.orderCode,
        customerId: order.customerId,
        storeId: order.storeId,
        expiresAt: order.expiresAt,
        remainingSeconds: Math.round((order.expiresAt.getTime() - now.getTime()) / 1000),
      });
    }
  }

  private async expireOverdueOrders(): Promise<number> {
    const now = new Date();

    // `status` + `expiresAt` kompozit indeksi bo'yicha tez qidiruv.
    const overdue = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.WAITING_FOR_STORE,
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        orderCode: true,
        customerId: true,
        storeId: true,
        neighborhoodId: true,
      },
      take: BATCH_SIZE,
    });

    if (overdue.length === 0) return 0;

    let expiredCount = 0;

    for (const order of overdue) {
      // Har biri ALOHIDA tranzaksiyada: bitta buyurtma xato bersa,
      // qolganlari baribir qayta ishlansin.
      try {
        const cancelled = await this.prisma.$transaction(async (tx) => {
          const result = await tx.order.updateMany({
            where: {
              id: order.id,
              // Compare-and-swap: shu oraliqda do'konchi tasdiqlagan
              // bo'lsa, count=0 bo'ladi va biz uni bekor qilmaymiz.
              status: OrderStatus.WAITING_FOR_STORE,
            },
            data: {
              status: OrderStatus.CANCELLED,
              cancelledAt: now,
              expiresAt: null,
            },
          });

          if (result.count === 0) return false; // do'konchi ulgurdi

          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: OrderStatus.WAITING_FOR_STORE,
              toStatus: OrderStatus.CANCELLED,
              // Server amali — hech qanday foydalanuvchi bajarmagan.
              changedByUserId: null,
              note: 'Do\'kon belgilangan vaqtda javob bermadi',
            },
          });

          return true;
        });

        if (!cancelled) continue;

        expiredCount += 1;

        // Event tranzaksiyadan TASHQARIDA. Ilgari u `$transaction`
        // ichida chiqarilardi — tranzaksiya keyin rollback bo'lsa,
        // mijoz "buyurtmangiz bekor qilindi" xabarini olgan, lekin
        // buyurtma bazada tirik qolgan bo'lardi.
        this.realtime.timerExpired({
          orderId: order.id,
          orderCode: order.orderCode,
          customerId: order.customerId,
          storeId: order.storeId,
          neighborhoodId: order.neighborhoodId,
        });

        void this.pushNotify(
          { userId: order.customerId },
          `⏰ Vaqt tugagani sababli buyurtmangiz (#${order.orderCode}) avtomatik bekor qilindi.`,
        );
        void this.pushNotify(
          { storeId: order.storeId },
          `⏰ Do'kon o'z vaqtida javob bermagani sababli buyurtma (#${order.orderCode}) avtomatik bekor qilindi.`,
        );
      } catch (error) {
        this.logger.error(
          { err: error, orderId: order.id, orderCode: order.orderCode },
          'Buyurtmani avtomatik bekor qilishda xato',
        );
      }
    }

    if (expiredCount > 0) {
      this.logger.info({ count: expiredCount }, 'Buyurtmalar avtomatik bekor qilindi');
    }

    return expiredCount;
  }

  /**
   * Kuryer izlanmoqda holatida qotib qolgan buyurtmalar.
   *
   * Do'kon "Kuryer chaqirish" bosgach barcha onlayn kuryerlarga xabar
   * ketadi, lekin hech kim javob bermasligi mumkin (masalan, mahallada
   * bo'sh kuryer yo'q). Cheksiz "izlanmoqda" holatida qolib ketmasin
   * deb, muddat tugagach do'kon STORE_ACCEPTED holatiga qaytariladi —
   * u yerda "Buyurtma tayyor (Kuryer chaqirish)" tugmasi yana chiqadi
   * va do'kon qayta urinishi mumkin. Buyurtmaning o'zi BEKOR QILINMAYDI:
   * do'kon taomni allaqachon tayyorlagan.
   */
  private async expireCourierSearches(): Promise<number> {
    const now = new Date();

    const overdue = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.COURIER_SEARCHING,
        expiresAt: { lte: now },
      },
      select: { id: true, orderCode: true, storeId: true },
      take: BATCH_SIZE,
    });

    if (overdue.length === 0) return 0;

    let expiredCount = 0;

    for (const order of overdue) {
      try {
        const updatedOrder = await this.prisma.$transaction(async (tx) => {
          const result = await tx.order.updateMany({
            where: {
              id: order.id,
              // Compare-and-swap: shu oraliqda kuryer qabul qilgan
              // bo'lsa, count=0 bo'ladi va biz uni qaytarmaymiz.
              status: OrderStatus.COURIER_SEARCHING,
            },
            data: {
              status: OrderStatus.STORE_ACCEPTED,
              expiresAt: null,
              courierSearchFailedAt: now,
            },
          });

          if (result.count === 0) return null; // kuryer ulgurdi

          await tx.orderStatusHistory.create({
            data: {
              orderId: order.id,
              fromStatus: OrderStatus.COURIER_SEARCHING,
              toStatus: OrderStatus.STORE_ACCEPTED,
              changedByUserId: null,
              note: 'Hech qanday kuryer belgilangan vaqtda javob bermadi. Do\'kon qayta urinishi mumkin.',
            },
          });

          return tx.order.findUniqueOrThrow({
            where: { id: order.id },
            include: ORDER_INCLUDE,
          });
        });

        if (!updatedOrder) continue;

        expiredCount += 1;

        this.realtime.statusChanged({
          order: toOrderSnapshot(updatedOrder),
          fromStatus: OrderStatus.COURIER_SEARCHING,
          reason: 'Kuryer topilmadi',
        });

        void this.pushNotify(
          { storeId: order.storeId },
          `😔 Hech qanday kuryer javob bermadi (#${order.orderCode}). "Kuryer chaqirish" tugmasini qayta bosib ko'ring.`,
        );
      } catch (error) {
        this.logger.error(
          { err: error, orderId: order.id, orderCode: order.orderCode },
          'Kuryer qidiruvi muddatini tugatishda xato',
        );
      }
    }

    if (expiredCount > 0) {
      this.logger.info(
        { count: expiredCount },
        'Kuryer topilmagan buyurtmalar STORE_ACCEPTED holatiga qaytarildi',
      );
    }

    return expiredCount;
  }

  private async pushNotify(
    target: { storeId: string } | { courierId: string } | { userId: string },
    text: string,
  ): Promise<void> {
    try {
      const user =
        'userId' in target
          ? await this.prisma.user.findUnique({
              where: { id: target.userId },
              select: { telegramId: true, expoPushToken: true },
            })
          : (
              await this.prisma.userRole.findFirst({
                where: target,
                select: { user: { select: { telegramId: true, expoPushToken: true } } },
              })
            )?.user;

      if (user?.expoPushToken) {
        void ExpoPushService.sendPushNotifications([
          {
            to: user.expoPushToken,
            title: "Qo'rg'on Dastavka",
            body: text,
            // Bu job'dan chiqadigan HAMMA xabar — sodir bo'lib bo'lgan
            // ish haqida (muddat tugadi, kuryer topilmadi). Hech biri
            // javob talab qilmaydi, shuning uchun jim.
            ...pushChannel('info'),
          },
        ]);
      } else if (this.telegramBot && user?.telegramId) {
        await this.telegramBot.sendMessage(Number(user.telegramId), text);
      }
    } catch {
      // Push muvaffaqiyatsiz bo'lsa ham job to'xtamaydi
    }
  }
}
