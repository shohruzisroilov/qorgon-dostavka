import { Prisma, type PrismaClient } from '@prisma/client';
import {
  ACTIVE_ORDER_STATUSES,
  MAX_CONCURRENT_ORDERS,
  OrderStatus,
  RoleName,
  type AuthContext,
  type OrderDetailDto,
  type OrderDto,
  type PaginatedResult,
} from '@qorgon/types';
import type { CreateOrderInput, ListOrdersQuery } from '@qorgon/shared';
import { ORDER_SORT_FIELDS } from '@qorgon/shared';
import { SettingKey } from '@qorgon/database';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { paginated, parseSort, toPrismaPagination } from '../../shared/utils/pagination';
import { UserService } from '../users/user.service';
import { StoreService } from '../stores/store.service';
import { SettingsService } from '../settings/settings.service';
import { BalanceService } from '../balances/balance.service';
import { RealtimePublisher } from '../websocket/realtime.publisher';
import { TelegramBotService } from '../telegram-bot/telegram-bot.service';
import {
  ExpoPushService,
  pushChannel,
  type PushKind,
} from '../../shared/services/expo-push.service';
import {
  ORDER_INCLUDE,
  toOrderDto,
  toOrderSnapshot,
  type OrderWithRelations,
} from './order.mapper';
import { assertCanView, buildScopedWhere } from './order.scope';
import { allocateOrderCode } from './order-code-generator';
import type { Redis } from 'ioredis';
import { assertTransition, canCustomerCancel, canStoreCancel, hasStoreSetAmount } from './order-state-machine';

export class OrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly userService: UserService,
    private readonly storeService: StoreService,
    private readonly settingsService: SettingsService,
    private readonly balanceService: BalanceService,
    private readonly realtime: RealtimePublisher,
    private readonly telegramBot?: TelegramBotService,
    private readonly redis?: Redis,
  ) {}

  /**
   * Do'kon egasiga yoki kuryerga push yuboradi.
   *
   * Mini App yopiq bo'lsa WebSocket va undagi ovoz umuman ishlamaydi —
   * shu yerdan yuborilgan xabar Telegram'ning o'z push+ovoz tizimi
   * bilan yetib boradi. Xato (telegramId yo'q, tarmoq nosozligi)
   * buyurtma oqimini TO'XTATMASLIGI kerak, shuning uchun jimgina
   * yutiladi — buyurtma bari bir yaratiladi/biriktiriladi, faqat
   * bildirishnoma yetib bormay qolishi mumkin.
   *
   * `kind` sukut bo'yicha `'info'`, ya'ni JIM. Ovoz ataylab so'ralishi
   * kerak: yangi chaqiruv qo'shgan odam uni o'ylab qo'yadi, e'tibordan
   * chetda qolgan holat esa jim bo'ladi — teskarisi bo'lsa, har yangi
   * xabar ovoz chalib, buyurtma signalini ma'nosizlantirardi.
   */
  private async pushNotify(
    target: { storeId: string } | { courierId: string } | { userId: string },
    text: string,
    buttonText?: string,
    kind: PushKind = 'info',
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
            ...pushChannel(kind),
          },
        ]);
      } else if (this.telegramBot && user?.telegramId) {
        await this.telegramBot.sendOrderAudioAlert(
          Number(user.telegramId),
          text,
          buttonText,
          kind !== 'new-order',
        );
      }
    } catch {
      // Push muvaffaqiyatsiz bo'lsa ham buyurtma oqimi davom etadi
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // REAL-TIME
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Buyurtmani real-time payload'iga aylantiradi.
   *
   * `toDto` dan FARQI: bu yerda hech qanday `auth` yo'q va hech narsa
   * yashirilmaydi — to'liq holat beriladi. Kim nimani ko'rishini
   * `RealtimePublisher` qabul qiluvchiga qarab hal qiladi. Ilgari bu
   * qaror chiqaruvchi tomonda qilinib, amalni bajargan odamning
   * huquqlari begona qabul qiluvchiga tatbiq etilardi.
   */
  // ═══════════════════════════════════════════════════════════════════
  // YARATISH
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Mijoz buyurtma yaratadi.
   *
   * Client YUBORMAYDIGAN, lekin server belgilaydigan maydonlar:
   *   customerId     ← auth kontekstidan
   *   neighborhoodId ← mijoz rolidan
   *   orderCode      ← generatsiya
   *   status         ← PENDING_STORE_CONFIRMATION
   *   expiresAt      ← now + sozlamadagi timeout
   *
   * Bu ro'yxat muhim: agar `customerId` client'dan olinsa, istalgan
   * mijoz boshqa birov nomidan buyurtma bera olardi.
   */
  async create(auth: AuthContext, input: CreateOrderInput): Promise<OrderDto> {
    // 0. Anti-Spam Rate Limiting (10 daqiqada max 3 ta buyurtma)
    if (this.redis) {
      const rateKey = `rate:order:create:${auth.userId}`;
      const count = await this.redis.incr(rateKey);
      if (count === 1) {
        await this.redis.expire(rateKey, 600);
      }
      if (count > 3) {
        throw new AppError({
          statusCode: 429,
          code: ErrorCode.RATE_LIMITED,
          message: 'Siz juda ko\'p buyurtma berdingiz. Iltimos, 10 daqiqa kuting.',
        });
      }
    }

    // 1. Mijozning mahallasi (onboarding tugallanmagan bo'lsa xato beradi)
    const neighborhoodId = this.userService.requireCustomerNeighborhood(auth);

    // 2. Do'kon shu mahallada va ochiqmi
    await this.storeService.assertOrderable(neighborhoodId, input.storeId);

    // 2.1 Do'kon balansi yetarlimi?
    const balance = await this.balanceService.isSufficient({ storeId: input.storeId });
    if (!balance.sufficient) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INSUFFICIENT_BALANCE,
        message: 'Do\'kon balansi yetarli bo\'lmaganligi sababli yangi buyurtma qabul qila olmaydi',
        internalDetail: `storeId=${input.storeId} balans=${balance.amount} chegara=${balance.threshold}`,
      });
    }

    // 3. Timer muddati sozlamadan — MIJOZNING MAHALLASI bo'yicha.
    //    Har mahalla o'z timerini belgilaydi; mahalla qiymat bermagan
    //    bo'lsa global standartga tushadi.
    const timeoutMinutes = await this.settingsService.getInt(
      SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES,
      neighborhoodId,
    );

    // 4. Bitta faol buyurtma cheklovi.
    //    Mijoz bir vaqtda bir nechta ochiq buyurtma bersa, do'konchi va
    //    kuryer chalkashadi. MVP uchun bitta faol buyurtma yetarli.
    const activeCount = await this.prisma.order.count({
      where: {
        customerId: auth.userId,
        status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] },
      },
    });

    if (activeCount > 0) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.CONFLICT,
        message: 'Sizda tugallanmagan buyurtma bor. Avval uni yakunlang.',
        internalDetail: `user=${auth.userId} da ${activeCount} ta faol buyurtma`,
      });
    }

    const order = await this.createWithCodeRetry({
      customerId: auth.userId,
      storeId: input.storeId,
      neighborhoodId,
      deliveryAddress: input.deliveryAddress ?? null,
      customerNote: input.customerNote,
      timeoutMinutes,
    });

    // Event'lar tranzaksiya YAKUNLANGANDAN keyin — ichida chiqarilsa,
    // keyinchalik rollback bo'lganda mavjud bo'lmagan buyurtma haqida
    // xabar allaqachon yuborilgan bo'lardi va uni qaytarib bo'lmasdi.
    const snapshot = toOrderSnapshot(order);
    this.realtime.orderCreated(snapshot);
    this.realtime.statusChanged({
      order: snapshot,
      fromStatus: null,
    });
    void this.pushNotify(
      { storeId: order.storeId },
      `🚨 *YANGI BUYURTMA KELDI!*\n\nMijoz: *${snapshot.customerName ?? 'noma\'lum'}*\n\nDo'konchi, zudlik bilan buyurtmani tasdiqlang!`,
      '⚡️ Buyurtmani qabul qilish',
      'new-order',
    );

    return toOrderDto(order, auth);
  }

  /**
   * Kod to'qnashuvida qayta urinish.
   *
   * `allocateOrderCode` oldindan tekshiradi, lekin parallel so'rovlar
   * orasida poyga bo'lishi mumkin: ikkalasi ham "bo'sh" deb topib, biri
   * yozadi, ikkinchisi `P2002` oladi. Shu holatda butun tranzaksiyani
   * yangi kod bilan qaytadan bajaramiz.
   */
  private async createWithCodeRetry(params: {
    customerId: string;
    storeId: string;
    neighborhoodId: string;
    deliveryAddress?: string | null;
    /**
     * Ixtiyoriy: mijoz nima olishini do'kon bilan telefonda kelishadi,
     * shuning uchun izohsiz buyurtma normal holat.
     */
    customerNote?: string;
    timeoutMinutes: number;
  }): Promise<OrderWithRelations> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const orderCode = await allocateOrderCode(tx);
          const now = new Date();
          const expiresAt = new Date(now.getTime() + params.timeoutMinutes * 60_000);

          const created = await tx.order.create({
            data: {
              orderCode,
              customerId: params.customerId,
              storeId: params.storeId,
              neighborhoodId: params.neighborhoodId,
              status: OrderStatus.WAITING_FOR_STORE,
              // Katalogsiz model: summa 0 dan boshlanadi, do'konchi
              // tasdiqlashda belgilaydi. DB CHECK constraint
              // `totalAmount = subtotal + fee` shu yerda ham bajariladi.
              subtotalAmount: 0,
              deliveryFee: 0,
              totalAmount: 0,
              deliveryAddress: params.deliveryAddress ?? null,
              customerNote: params.customerNote,
              expiresAt,
            },
            include: ORDER_INCLUDE,
          });

          await tx.orderStatusHistory.create({
            data: {
              orderId: created.id,
              fromStatus: null,
              toStatus: OrderStatus.NEW,
              changedByUserId: params.customerId,
              note: 'Buyurtma yaratildi',
            },
          });

          await tx.orderStatusHistory.create({
            data: {
              orderId: created.id,
              fromStatus: OrderStatus.NEW,
              toStatus: OrderStatus.WAITING_FOR_STORE,
              changedByUserId: params.customerId,
              note: 'Do\'kon tasdiqlashi kutilmoqda',
            },
          });

          return created;
        });
      } catch (error) {
        const isCodeCollision =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          (error.meta?.target as string[] | undefined)?.includes('orderCode');

        if (isCodeCollision && attempt < 2) continue;
        throw error;
      }
    }

    throw new AppError({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Buyurtma yaratib bo\'lmadi',
      internalDetail: 'orderCode to\'qnashuvi 3 marta takrorlandi',
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // O'QISH
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Kuryerda hozir faol buyurtma bormi (COURIER_ASSIGNED yoki IN_PROGRESS).
   *
   * "Bir vaqtda bitta buyurtma" qoidasining o'qish tarafi: band kuryer
   * ro'yxatda yangi takliflarni ko'rmaydi. Kuryer bo'lmagan rollar uchun
   * har doim `false` — ularga bu cheklov tegishli emas.
   */
  private async courierHasActiveOrder(auth: AuthContext): Promise<boolean> {
    const courierId = auth.activeRole.courierId;
    if (auth.activeRole.role !== RoleName.COURIER || !courierId) return false;

    const activeCount = await this.prisma.order.count({
      where: {
        courierId,
        status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] },
      },
    });
    return activeCount > 0;
  }

  async list(auth: AuthContext, query: ListOrdersQuery): Promise<PaginatedResult<OrderDto>> {
    // Band kuryerga (allaqachon faol buyurtmasi bor) yangi takliflar
    // ko'rsatilmaydi — bir vaqtda bitta buyurtma. Buni scope filtriga
    // uzatamiz; qamrov mantig'i o'zi `order.scope`da (sof funksiya) turadi.
    const courierHasActiveOrder = await this.courierHasActiveOrder(auth);
    const where = buildScopedWhere(auth, query, { courierHasActiveOrder });

    const { skip, take } = toPrismaPagination(query);
    const orderBy = parseSort(query.sort, ORDER_SORT_FIELDS, {
      field: 'createdAt',
      direction: 'desc',
    });

    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, skip, take, orderBy, include: ORDER_INCLUDE }),
      this.prisma.order.count({ where }),
    ]);

    return paginated(items.map((o) => toOrderDto(o, auth)), {
      page: query.page,
      limit: query.limit,
      total,
    });
  }

  async getById(auth: AuthContext, orderId: string): Promise<OrderDetailDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        ...ORDER_INCLUDE,
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            note: true,
            createdAt: true,
          },
        },
      },
    });

    if (!order) throw AppError.notFound('Buyurtma topilmadi');

    assertCanView(auth, order);

    return {
      ...toOrderDto(order, auth),
      statusHistory: order.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus as OrderStatus | null,
        toStatus: h.toStatus as OrderStatus,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    };
  }

  // ═══════════════════════════════════════════════════════════════════
  // BEKOR QILISH
  // ═══════════════════════════════════════════════════════════════════

  async cancelByCustomer(
    auth: AuthContext,
    orderId: string,
    reason?: string,
  ): Promise<OrderDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, customerId: true, status: true, subtotalAmount: true },
    });

    if (!order) throw AppError.notFound('Buyurtma topilmadi');

    if (order.customerId !== auth.userId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    const current = order.status as OrderStatus;

    if (!canCustomerCancel({ status: current, subtotalAmount: order.subtotalAmount })) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message:
          'Do\'kon buyurtma summasini kiritgandan keyin uni bekor qilib bo\'lmaydi. ' +
          'Do\'kon bilan bog\'laning.',
        internalDetail: `order=${orderId} status=${current} subtotal=${order.subtotalAmount.toString()}`,
      });
    }

    assertTransition({
      from: current,
      to: OrderStatus.CANCELLED,
      actorRole: RoleName.CUSTOMER,
      orderId,
    });

    const formattedReason = reason ? `Mijoz bekor qildi: ${reason}` : 'Mijoz buyurtmani bekor qildi';

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.CANCELLED,
      changedByUserId: auth.userId,
      note: formattedReason,
      extraData: { cancelledAt: new Date(), expiresAt: null },
    });

    // Do'kon buyurtmani tayyorlashni boshlab yubormasligi uchun bu
    // xabar darhol yetib borishi kerak.
    this.realtime.statusChanged({
      order: toOrderSnapshot(updated),
      fromStatus: current,
      reason: reason ?? 'Mijoz bekor qildi',
    });
    void this.pushNotify(
      { storeId: updated.storeId },
      '❌ Mijoz buyurtmani bekor qildi.',
    );

    return toOrderDto(updated, auth);
  }

  async cancelByAdmin(auth: AuthContext, orderId: string, reason: string): Promise<OrderDto> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, neighborhoodId: true, storeId: true, customerId: true },
    });

    if (!order) throw AppError.notFound('Buyurtma topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (order.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Bu buyurtma sizning mahallangizda emas');
      }
    }

    const current = order.status as OrderStatus;
    assertTransition({
      from: current,
      to: OrderStatus.CANCELLED,
      actorRole: auth.activeRole.role,
      orderId,
    });

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.CANCELLED,
      changedByUserId: auth.userId,
      note: `Admin bekor qildi. Sabab: ${reason}`,
      extraData: {
        cancelledAt: new Date(),
        expiresAt: null,
      },
    });

    this.realtime.statusChanged({
      order: toOrderSnapshot(updated),
      fromStatus: current,
      reason: `Admin bekor qildi. Sabab: ${reason}`,
    });

    return toOrderDto(updated, auth);
  }

  /**
   * Status o'tishini ATOMIK bajaradi.
   *
   * `updateMany` + `where: { status: expectedStatus }` — compare-and-swap.
   * Ikki parallel so'rov (masalan mijoz bekor qilmoqda, do'konchi ayni
   * paytda tasdiqlamoqda) kelganda faqat bittasi o'tadi.
   */
  private async applyTransition(params: {
    orderId: string;
    expectedStatus: OrderStatus;
    newStatus: OrderStatus;
    changedByUserId: string | null;
    note: string;
    extraData?: Prisma.OrderUncheckedUpdateManyInput;
    /**
     * CAS'dan OLDIN, xuddi shu tranzaksiya ichida ishlaydigan qo'shimcha
     * shart. Xato tashlasa — o'tish bekor bo'ladi (rollback). Poyga
     * xavfsiz bo'lishi kerak bo'lgan cheklovlar uchun (masalan "kuryerda
     * bir vaqtda faqat bitta faol buyurtma") — tekshiruv va yozuv bir
     * atomik oynada bo'ladi.
     */
    precondition?: (tx: Prisma.TransactionClient) => Promise<void>;
  }): Promise<OrderWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      if (params.precondition) {
        await params.precondition(tx);
      }

      const result = await tx.order.updateMany({
        where: { id: params.orderId, status: params.expectedStatus },
        data: { status: params.newStatus, ...params.extraData },
      });

      if (result.count === 0) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.INVALID_ORDER_TRANSITION,
          message: 'Buyurtma holati o\'zgargan, sahifani yangilang',
          internalDetail:
            `order=${params.orderId}: ${params.expectedStatus} → ${params.newStatus} ` +
            'compare-and-swap yutqazdi (parallel o\'zgarish)',
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: params.orderId,
          fromStatus: params.expectedStatus,
          toStatus: params.newStatus,
          changedByUserId: params.changedByUserId,
          note: params.note,
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: params.orderId },
        include: ORDER_INCLUDE,
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // DO'KONCHI AMALLARI
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Do'konchi buyurtmani tasdiqlaydi va NARXNI BELGILAYDI.
   *
   * Katalogsiz model tufayli narx aynan shu yerda paydo bo'ladi
   * (§4.1 api-contract). Shuning uchun bu yerda ikkita himoya kerak:
   *   1. Maksimal summa cheklovi — do'konchi xato bilan 45 000 o'rniga
   *      45 000 000 yozib yuborishi mumkin
   *   2. `totalAmount = subtotal + fee` — DB CHECK constraint ham
   *      buni tekshiradi, lekin bu yerda tushunarli xato beramiz
   */
  /**
   * Do'konchi buyurtmani DARHOL qabul qiladi — summa kiritmasdan.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  Nega summa bu yerda emas
   *
   *  Ilgari "Qabul qilish" bosilganda summa kiritish oynasi ochilardi.
   *  Do'konchi mijoz bilan telefonda gaplashib summani aniqlaguncha
   *  tasdiqlash taymeri tugab, buyurtma avtomatik bekor bo'lib ketardi.
   *
   *  Endi qabul qilish taymerni DARHOL to'xtatadi. Summa keyinroq,
   *  "Kuryer chaqirish" bosqichida (`markReadyByStore`) kiritiladi —
   *  do'konchi shoshilmasdan mijoz bilan kelishib oladi.
   * ══════════════════════════════════════════════════════════════════════
   */
  async confirmByStore(auth: AuthContext, orderId: string): Promise<OrderDto> {
    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingiz do\'konga bog\'lanmagan',
        `user=${auth.userId}`,
      );
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, storeId: true, status: true },
    });

    if (!order) throw AppError.notFound('Buyurtma topilmadi');
    if (order.storeId !== storeId) throw AppError.notFound('Buyurtma topilmadi');

    const current = order.status as OrderStatus;

    assertTransition({
      from: current,
      to: OrderStatus.STORE_ACCEPTED,
      actorRole: RoleName.STORE_OWNER,
      orderId,
    });

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.STORE_ACCEPTED,
      changedByUserId: auth.userId,
      note: "Do'kon qabul qildi (summa keyin kiritiladi).",
      extraData: {
        confirmedAt: new Date(),
        // Timer to'xtaydi — do'kon javob berdi, endi kutish muddati yo'q.
        expiresAt: null,
      },
    });

    const snapshot = toOrderSnapshot(updated);
    this.realtime.storeAccepted(snapshot);
    // Taymer to'xtadi — client countdown'ni darhol o'chirishi uchun.
    this.realtime.timerTick({
      id: snapshot.id,
      orderCode: snapshot.orderCode,
      storeId: snapshot.storeId,
      customerId: snapshot.customerId,
      expiresAt: null,
      remainingSeconds: 0,
    });
    this.realtime.statusChanged({ order: snapshot, fromStatus: current });
    void this.pushNotify(
      { userId: snapshot.customerId },
      `✅ «${snapshot.storeName}» buyurtmangizni qabul qildi va tayyorlashni boshladi!`,
    );

    return toOrderDto(updated, auth);
  }

  /**
   * Buyurtma tayyor — summani belgilaydi va kuryer qidiradi.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  Narx aynan shu yerda paydo bo'ladi (katalogsiz model)
   *
   *  Do'konchi mahsulot SUMMASINI kiritadi. Kuryer xizmat haqini esa
   *  do'konchi EMAS — SUPER_ADMIN mahalla sozlamasida belgilaydi
   *  (`ORDER_DELIVERY_FEE`), shuning uchun u avtomatik qo'shiladi.
   *
   *  `subtotalAmount` ixtiyoriy: kuryer topilmay buyurtma qayta
   *  STORE_ACCEPTED ga qaytgan bo'lsa (qayta chaqirish), summa allaqachon
   *  kiritilgan — uni saqlab qolamiz.
   * ══════════════════════════════════════════════════════════════════════
   */
  async markReadyByStore(
    auth: AuthContext,
    orderId: string,
    subtotalAmount?: string,
  ): Promise<OrderDto> {
    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz do\'konga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        storeId: true,
        status: true,
        neighborhoodId: true,
        subtotalAmount: true,
      },
    });

    if (!order || order.storeId !== storeId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    const current = order.status as OrderStatus;

    assertTransition({
      from: current,
      to: OrderStatus.COURIER_SEARCHING,
      actorRole: RoleName.STORE_OWNER,
      orderId,
    });

    // Summa: yangi kiritilgan bo'lsa o'shani, aks holda mavjudini
    // (qayta chaqirish holati) olamiz.
    const subtotal =
      subtotalAmount !== undefined
        ? new Prisma.Decimal(subtotalAmount)
        : order.subtotalAmount;

    if (subtotal.lessThanOrEqualTo(0)) {
      throw AppError.validation('Mahsulot summasi kiritilishi shart (masalan: 60 000)');
    }

    // Xato kiritishdan himoya — chegara mahalla sozlamasidan.
    const maxSubtotal = await this.settingsService.getInt(
      SettingKey.ORDER_MAX_SUBTOTAL,
      order.neighborhoodId,
    );
    if (subtotal.greaterThan(maxSubtotal)) {
      throw AppError.validation(`Buyurtma summasi juda katta (maksimal ${maxSubtotal})`);
    }

    // Kuryer xizmat haqi — SUPER_ADMIN mahalla sozlamasidan.
    const deliveryFeeStr = await this.settingsService.getDecimalString(
      SettingKey.ORDER_DELIVERY_FEE,
      order.neighborhoodId,
    );
    const deliveryFee = new Prisma.Decimal(deliveryFeeStr);

    // Kuryer belgilangan muddatda javob bermasa, fon vazifasi buyurtmani
    // STORE_ACCEPTED holatiga qaytarishi uchun deadline kerak.
    const timeoutMinutes = await this.settingsService.getInt(
      SettingKey.ORDER_COURIER_ACCEPT_TIMEOUT_MINUTES,
      order.neighborhoodId,
    );
    const expiresAt = new Date(Date.now() + timeoutMinutes * 60_000);

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.COURIER_SEARCHING,
      changedByUserId: auth.userId,
      note: `Do'kon buyurtmani tayyorladi. Summa: ${subtotal.toString()}, yetkazish: ${deliveryFee.toString()}. Kuryer chaqirildi.`,
      extraData: {
        subtotalAmount: subtotal,
        deliveryFee,
        totalAmount: subtotal.plus(deliveryFee),
        expiresAt,
        // Qayta urinish bo'lishi mumkin — oldingi muvaffaqiyatsizlik
        // belgisi endi eskirgan.
        courierSearchFailedAt: null,
      },
    });

    const snapshot = toOrderSnapshot(updated);
    this.realtime.statusChanged({ order: snapshot, fromStatus: current });
    void this.pushNotify(
      { userId: snapshot.customerId },
      `🍳 «${snapshot.storeName}» buyurtmangizni tayyorladi! Kuryer izlanmoqda.`,
    );

    // Kuryer qidirish va biriktirish
    void this.autoAssignCourier(updated.id);

    return toOrderDto(updated, auth);
  }

  /**
   * Do'kon buyurtma summasini o'zgartiradi (kuryer olingunga qadar `pickedUpAt === null`).
   *
   * Agar do'kon buyurtma summasini xato kiritgan bo'lsa (masalan 50.000 o'rniga 500.000),
   * kuryer mahsulotni olgunga qadar (`pickedUpAt === null`) do'kon egasi summani to'g'rilashi mumkin.
   */
  async updateSubtotalByStore(
    auth: AuthContext,
    orderId: string,
    subtotalAmount: string,
  ): Promise<OrderDto> {
    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz do\'konga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        storeId: true,
        status: true,
        neighborhoodId: true,
        subtotalAmount: true,
        deliveryFee: true,
        pickedUpAt: true,
        courierId: true,
      },
    });

    if (!order || order.storeId !== storeId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    const current = order.status as OrderStatus;

    if (current === OrderStatus.COMPLETED || current === OrderStatus.CANCELLED) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Yakunlangan yoki bekor qilingan buyurtma summasini o\'zgartirib bo\'lmaydi',
      });
    }

    if (order.pickedUpAt) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Kuryer mahsulotni olib bo\'lgan — endi summani o\'zgartirib bo\'lmaydi',
      });
    }

    const subtotal = new Prisma.Decimal(subtotalAmount);
    if (subtotal.lessThanOrEqualTo(0)) {
      throw AppError.validation('Mahsulot summasi kiritilishi shart (masalan: 60 000)');
    }

    const maxSubtotal = await this.settingsService.getInt(
      SettingKey.ORDER_MAX_SUBTOTAL,
      order.neighborhoodId,
    );
    if (subtotal.greaterThan(maxSubtotal)) {
      throw AppError.validation(`Buyurtma summasi juda katta (maksimal ${maxSubtotal})`);
    }

    const deliveryFee = order.deliveryFee ?? new Prisma.Decimal(0);
    const totalAmount = subtotal.plus(deliveryFee);
    const oldSubtotalStr = order.subtotalAmount ? order.subtotalAmount.toString() : '0';

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: orderId },
        data: {
          subtotalAmount: subtotal,
          totalAmount,
        },
      });

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: current,
          toStatus: current,
          changedByUserId: auth.userId,
          note: `Do'kon buyurtma summasini o'zgartirdi: ${oldSubtotalStr} so'm -> ${subtotal.toString()} so'm`,
        },
      });

      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: ORDER_INCLUDE,
      });
    });

    const snapshot = toOrderSnapshot(updated);
    this.realtime.statusChanged({
      order: snapshot,
      fromStatus: current,
      reason: `Do'kon buyurtma summasini o'zgartirdi: ${subtotal.toString()} so'm`,
    });

    void this.pushNotify(
      { userId: snapshot.customerId },
      `✏️ «${snapshot.storeName}» buyurtma summasini ${subtotal.toString()} so'm deb yangiladi. Jami: ${totalAmount.toString()} so'm.`,
    );

    if (snapshot.courierId) {
      void this.pushNotify(
        { courierId: snapshot.courierId },
        `✏️ «${snapshot.storeName}» buyurtma summasini ${subtotal.toString()} so'm deb yangiladi. Jami: ${totalAmount.toString()} so'm.`,
      );
    }

    return toOrderDto(updated, auth);
  }

  async rejectByStore(
    auth: AuthContext,
    orderId: string,
    reason: string,
  ): Promise<OrderDto> {
    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz do\'konga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, storeId: true, status: true, subtotalAmount: true },
    });

    if (!order || order.storeId !== storeId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    if (hasStoreSetAmount(order.subtotalAmount)) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Mahsulot summasi kiritilgandan so\'ng do\'konchi buyurtmani bekor qila olmaydi',
      });
    }

    const current = order.status as OrderStatus;

    assertTransition({
      from: current,
      to: OrderStatus.CANCELLED,
      actorRole: RoleName.STORE_OWNER,
      orderId,
    });

    const formattedReason = reason.startsWith('Do\'kon') ? reason : `Do'konchi: ${reason}`;

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.CANCELLED,
      changedByUserId: auth.userId,
      note: formattedReason,
      extraData: { cancelledAt: new Date(), expiresAt: null },
    });

    const snapshot = toOrderSnapshot(updated);
    this.realtime.storeRejected(snapshot, reason);
    this.realtime.statusChanged({ order: snapshot, fromStatus: current, reason });
    // Mijoz Mini App'ni yopib qo'ygan bo'lishi mumkin — WebSocket
    // bildirishnomasi shu holatda yetib bormaydi. Sabab MUHIM: uni
    // bilmagan mijoz baribir do'konga qo'ng'iroq qilishga majbur
    // bo'ladi.
    void this.pushNotify(
      { userId: snapshot.customerId },
      `❌ Buyurtmangiz bekor qilindi. Sabab: ${reason}`,
    );

    return toOrderDto(updated, auth);
  }

  async assignCourier(
    auth: AuthContext,
    orderId: string,
    courierId: string,
    assertCourierAssignable: (params: { courierId: string; neighborhoodId: string }) => Promise<{ id: string; fullName: string }>,
  ): Promise<OrderDto> {
    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingiz do\'konga bog\'lanmagan',
        `user=${auth.userId}`,
      );
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, storeId: true, status: true, neighborhoodId: true },
    });

    if (!order || order.storeId !== storeId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    const current = order.status as OrderStatus;

    assertTransition({
      from: current,
      to: OrderStatus.COURIER_ASSIGNED,
      actorRole: RoleName.STORE_OWNER,
      orderId,
    });

    const courier = await assertCourierAssignable({
      courierId,
      neighborhoodId: order.neighborhoodId,
    });

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.COURIER_ASSIGNED,
      changedByUserId: auth.userId,
      note: `Do'konchi kuryer biriktirdi: ${courier.fullName}`,
      extraData: {
        courierId,
      },
    });

    const snapshot = toOrderSnapshot(updated);
    this.realtime.courierAssigned(snapshot);
    this.realtime.statusChanged({ order: snapshot, fromStatus: current });
    void this.pushNotify(
      { courierId },
      `🚴 Sizga yangi taklif! Do'kon: ${snapshot.storeName}. Qabul qilish uchun botni oching.`,
      undefined,
      'new-order',
    );

    return toOrderDto(updated, auth);
  }

  async acceptCourierAssignment(auth: AuthContext, orderId: string): Promise<OrderDto> {
    const courierId = auth.activeRole.courierId;
    if (!courierId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz kuryerga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, courierId: true, storeId: true },
    });

    if (!order) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    if (order.courierId && order.courierId !== courierId) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Kechirasiz, ushbu buyurtmani boshqa kuryer qabul qildi',
      });
    }

    const current = order.status as OrderStatus;
    assertTransition({
      from: current,
      to: OrderStatus.IN_PROGRESS,
      actorRole: RoleName.COURIER,
      orderId,
    });

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.IN_PROGRESS,
      changedByUserId: auth.userId,
      note: 'Kuryer buyurtmani qabul qildi',
      extraData: {
        courierId,
      },
      // Bir vaqtda faqat bitta faol buyurtma. Kuryer joriysini
      // yakunlamasdan ikkinchisini olsa, birinchi buyurtma kechikadi va
      // mijoz kuttiriladi. Tekshiruv tranzaksiya ICHIDA — aks holda
      // kuryer ikki taklifni deyarli bir vaqtda qabul qilib, ikkalasini
      // ham "band" holatga o'tkazib yuborishi mumkin edi. Qabul
      // qilinayotgan buyurtmaning o'zi (do'kon biriktirgan bo'lsa
      // COURIER_ASSIGNED) sanoqqa kirmasin — `id: { not: orderId }`.
      precondition: async (tx) => {
        const activeElsewhere = await tx.order.count({
          where: {
            courierId,
            status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] },
            id: { not: orderId },
          },
        });

        if (activeElsewhere >= MAX_CONCURRENT_ORDERS) {
          throw new AppError({
            statusCode: 409,
            code: ErrorCode.CONFLICT,
            message: 'Avval joriy buyurtmani yakunlang — bir vaqtda faqat bitta buyurtma olish mumkin',
            internalDetail: `courier=${courierId} da ${activeElsewhere} ta boshqa faol buyurtma`,
          });
        }
      },
    });

    const snapshot = toOrderSnapshot(updated);
    this.realtime.courierAccepted(snapshot);
    this.realtime.statusChanged({ order: snapshot, fromStatus: current });
    void this.pushNotify(
      { storeId: snapshot.storeId },
      `🚴 Kuryer (${snapshot.courierName ?? 'noma\'lum'}) buyurtmani qabul qildi va do'konga yo'l oldi!`,
    );
    void this.pushNotify(
      { userId: snapshot.customerId },
      `🚴 Kuryer (${snapshot.courierName ?? 'noma\'lum'}) buyurtmangizni olish uchun do'konga yo'l oldi!`,
    );

    return toOrderDto(updated, auth);
  }

  async rejectCourierAssignment(auth: AuthContext, orderId: string): Promise<OrderDto> {
    const courierId = auth.activeRole.courierId;
    if (!courierId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz kuryerga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, courierId: true, storeId: true },
    });

    if (!order || order.courierId !== courierId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    const current = order.status as OrderStatus;
    assertTransition({
      from: current,
      to: OrderStatus.STORE_ACCEPTED,
      actorRole: RoleName.COURIER,
      orderId,
    });

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.STORE_ACCEPTED,
      changedByUserId: auth.userId,
      note: 'Kuryer buyurtmani rad etdi',
      extraData: {
        courierId: null,
      },
    });

    // `courierId` allaqachon `null` — shuning uchun rad etgan kuryer
    // alohida beriladi, aks holda xabar unga yetib bormasdi va
    // buyurtma uning ro'yxatida osilib qolardi.
    const snapshot = toOrderSnapshot(updated);
    this.realtime.courierRejected(snapshot, courierId);
    this.realtime.statusChanged({
      order: snapshot,
      fromStatus: current,
      reason: 'Kuryer buyurtmani rad etdi',
    });
    void this.pushNotify(
      { storeId: snapshot.storeId },
      '⚠️ Kuryer taklifni rad etdi. Boshqa kuryer biriktiring.',
    );

    // Rad etilganda mahalladagi keyingi onlayn kuryerga avtomatik taklif yuborish
    void this.autoAssignCourier(updated.id, [courierId]);

    return toOrderDto(updated, auth);
  }

  async deliverOrder(auth: AuthContext, orderId: string): Promise<OrderDto> {
    const courierId = auth.activeRole.courierId;
    if (!courierId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz kuryerga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      // `neighborhoodId` — komissiya stavkasi mahalla sozlamasidan.
      select: { id: true, status: true, courierId: true, storeId: true, neighborhoodId: true },
    });

    if (!order || order.courierId !== courierId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    const current = order.status as OrderStatus;
    assertTransition({
      from: current,
      to: OrderStatus.COMPLETED,
      actorRole: RoleName.COURIER,
      orderId,
    });

    const { updated, deductions } = await this.prisma.$transaction(async (tx) => {
      // 1. Charge commissions
      const charged = await this.balanceService.deductCommissions(tx, {
        orderId,
        storeId: order.storeId,
        courierId,
        neighborhoodId: order.neighborhoodId,
      });

      // 2. Transition to COMPLETED
      const res = await tx.order.updateMany({
        where: { id: orderId, status: current },
        data: { status: OrderStatus.COMPLETED, completedAt: new Date(), deliveredAt: new Date() },
      });
      if (res.count === 0) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.INVALID_ORDER_TRANSITION,
          message: 'Buyurtma holati o\'zgargan',
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: current,
          toStatus: OrderStatus.COMPLETED,
          changedByUserId: auth.userId,
          note: 'Kuryer yetkazdi deb belgiladi, komissiya yechildi',
        },
      });

      const fresh = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: ORDER_INCLUDE,
      });

      return { updated: fresh, deductions: charged };
    });

    this.realtime.statusChanged({
      order: toOrderSnapshot(updated),
      fromStatus: current,
      reason: 'Buyurtma yetkazildi',
    });
    void this.pushNotify(
      { userId: updated.customerId },
      '🎉 Buyurtmangiz yetkazildi! Rahmat!',
    );
    void this.pushNotify(
      { storeId: updated.storeId },
      '✅ Buyurtma mijozga yetkazildi!',
    );

    // Komissiya event'lari commit'dan keyin — do'kon va kuryer
    // balansi ekranda darhol yangilanadi.
    await this.balanceService.announceCommissions(deductions);

    return toOrderDto(updated, auth);
  }

  /**
   * Kuryer buyurtmani DO'KONDAN OLDI.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  Nega alohida bosqich
   *
   *  Bu payt buyurtma oqimidagi qaytmas nuqta: shundan keyin kuryer
   *  buyurtmadan voz kecha olmaydi (`releaseOrder` bloklanadi). Bunga
   *  qadar esa voz kechsa buyurtma boshqa kuryerlarga qaytadi.
   *
   *  Status IN_PROGRESS'da qoladi — bu bosqich statusni emas, `pickedUpAt`
   *  belgisini o'zgartiradi. Shuning uchun `applyTransition` (status CAS)
   *  emas, `pickedUpAt: null` sharti bilan atomik `updateMany` ishlatamiz:
   *  ikki marta bosilsa ham faqat bittasi o'tadi.
   * ══════════════════════════════════════════════════════════════════════
   */
  async pickUpOrder(auth: AuthContext, orderId: string): Promise<OrderDto> {
    const courierId = auth.activeRole.courierId;
    if (!courierId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz kuryerga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, courierId: true },
    });

    if (!order || order.courierId !== courierId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    if ((order.status as OrderStatus) !== OrderStatus.IN_PROGRESS) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Buyurtma holati bu amalga imkon bermaydi',
        internalDetail: `order=${orderId} status=${order.status} (IN_PROGRESS kutilgan)`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        // `pickedUpAt: null` — ikki marta bosilganda ikkinchisi o'tmasin.
        where: { id: orderId, courierId, status: OrderStatus.IN_PROGRESS, pickedUpAt: null },
        data: { pickedUpAt: new Date() },
      });

      if (result.count === 0) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.INVALID_ORDER_TRANSITION,
          message: 'Buyurtma allaqachon olingan yoki holati o\'zgargan',
        });
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: OrderStatus.IN_PROGRESS,
          toStatus: OrderStatus.IN_PROGRESS,
          changedByUserId: auth.userId,
          note: 'Kuryer buyurtmani do\'kondan oldi',
        },
      });

      return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
    });

    const snapshot = toOrderSnapshot(updated);
    // Status o'zgarmadi, lekin `pickedUpAt` o'zgardi — client ro'yxatni
    // yangilashi uchun signal yuboramiz (client fromStatus/toStatus'ga
    // qaramaydi, shunchaki qayta yuklaydi).
    this.realtime.statusChanged({
      order: snapshot,
      fromStatus: OrderStatus.IN_PROGRESS,
      reason: 'Kuryer buyurtmani do\'kondan oldi',
    });
    void this.pushNotify(
      { userId: snapshot.customerId },
      '🚚 Kuryer buyurtmangizni do\'kondan oldi va sizga yo\'l oldi!',
    );
    void this.pushNotify(
      { storeId: snapshot.storeId },
      '🚚 Kuryer buyurtmani do\'kondan oldi.',
    );

    return toOrderDto(updated, auth);
  }

  /**
   * Kuryer buyurtmadan VOZ KECHDI (do'kondan olishdan oldin).
   *
   * ══════════════════════════════════════════════════════════════════════
   *  Nega bekor emas, hovuzga qaytarish
   *
   *  Ilgari bu amal buyurtmani butunlay CANCELLED qilardi — mijozda ham
   *  bekor bo'lib ketardi. Endi u buyurtmani COURIER_SEARCHING hovuziga
   *  qaytaradi va boshqa bo'sh kuryerlarga taklif qiladi: bitta kuryerning
   *  band bo'lishi mijozning buyurtmasini yo'q qilmasligi kerak.
   *
   *  Do'kondan OLINGANDAN keyin (pickedUpAt to'lgan) voz kechib bo'lmaydi —
   *  mahsulot kuryerda, buni telefonda do'kon bilan hal qilishadi.
   * ══════════════════════════════════════════════════════════════════════
   */
  async releaseOrder(auth: AuthContext, orderId: string, reason: string): Promise<OrderDto> {
    const courierId = auth.activeRole.courierId;
    if (!courierId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz kuryerga bog\'lanmagan');
    }

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, courierId: true, storeId: true, neighborhoodId: true, pickedUpAt: true },
    });

    if (!order || order.courierId !== courierId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    // Do'kondan olingan buyurtmadan voz kechib bo'lmaydi.
    if (order.pickedUpAt) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Buyurtmani do\'kondan olib bo\'lgansiz — endi bekor qila olmaysiz. Muammo bo\'lsa do\'kon bilan bog\'laning.',
        internalDetail: `order=${orderId} pickedUpAt=${order.pickedUpAt.toISOString()}`,
      });
    }

    const current = order.status as OrderStatus;
    assertTransition({
      from: current,
      to: OrderStatus.COURIER_SEARCHING,
      actorRole: RoleName.COURIER,
      orderId,
    });

    // Yangi qidiruv muddati — kuryer belgilangan vaqtda javob bermasa, fon
    // vazifasi buyurtmani STORE_ACCEPTED ga qaytarishi uchun.
    const timeoutMinutes = await this.settingsService.getInt(
      SettingKey.ORDER_COURIER_ACCEPT_TIMEOUT_MINUTES,
      order.neighborhoodId,
    );
    const expiresAt = new Date(Date.now() + timeoutMinutes * 60_000);

    const updated = await this.applyTransition({
      orderId,
      expectedStatus: current,
      newStatus: OrderStatus.COURIER_SEARCHING,
      changedByUserId: auth.userId,
      note: `Kuryer voz kechdi. Sabab: ${reason}`,
      extraData: {
        courierId: null,
        expiresAt,
        courierSearchFailedAt: null,
      },
    });

    // `courierId` allaqachon `null` — voz kechgan kuryer alohida beriladi,
    // aks holda buyurtma uning ro'yxatida osilib qolardi.
    const snapshot = toOrderSnapshot(updated);
    this.realtime.courierRejected(snapshot, courierId);
    this.realtime.statusChanged({
      order: snapshot,
      fromStatus: current,
      reason: `Kuryer voz kechdi. Sabab: ${reason}`,
    });
    void this.pushNotify(
      { storeId: snapshot.storeId },
      `⚠️ Kuryer buyurtmadan voz kechdi. Boshqa kuryer izlanmoqda. Sabab: ${reason}`,
    );

    // Voz kechilganda mahalladagi boshqa bo'sh kuryerlarga taklif yuborish.
    void this.autoAssignCourier(updated.id, [courierId]);

    return toOrderDto(updated, auth);
  }

  /**
   * Aqlli kuryer biriktirish (Smart Auto-Assign).
   *
   * Mahalladagi onlayn va bo'sh kuryerlar orasidan birinchisini tanlab
   * avtomatik biriktiradi. Kuryer rad etsa, rad etgan kuryerni chiqarib
   * tashlab navbatdagisiga taklif yuboradi.
   */
  async autoAssignCourier(orderId: string, excludeCourierIds: string[] = []): Promise<boolean> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, neighborhoodId: true, storeId: true },
    });

    if (!order) return false;

    // Mahalladagi barcha aktiv, onlayn va BAND BO'LMAGAN kuryerlarni
    // topamiz. Band kuryer (faol buyurtmasi bor) yangi taklif olmaydi —
    // bir vaqtda bitta buyurtma; aks holda birinchi buyurtma kechikardi.
    const couriers = await this.prisma.courier.findMany({
      where: {
        neighborhoodId: order.neighborhoodId,
        status: 'ACTIVE',
        isOnline: true,
        id: { notIn: excludeCourierIds },
        orders: { none: { status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } } },
      },
      select: { id: true },
    });

    const fullOrder = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });

    if (!fullOrder) return false;

    const snapshot = toOrderSnapshot(fullOrder);
    for (const courier of couriers) {
      const bal = await this.balanceService.isSufficient({ courierId: courier.id });
      if (!bal.sufficient) continue;

      void this.pushNotify(
        { courierId: courier.id },
        // Summa do'kon uni KIRITGANDAN keyin ko'rsatiladi. Bu oqimda u
        // har doim kiritilgan (`markReadyByStore`), lekin 0 chiqib
        // qolsa kuryer "tekin ish" degan xulosaga kelardi.
        `🛵 *YANGI YETKAZISH TAKLIFI!*\n\nDo'kon: *${snapshot.storeName}*` +
          (Number(snapshot.totalAmount) > 0 ? `\nSumma: *${snapshot.totalAmount} so'm*` : '') +
          `\n\nKuryer, qabul qilish uchun pastdagi tugmani bosing!`,
        '⚡️ Taklifni qabul qilish',
        'new-order',
      );
    }

    return true;
  }

  /**
   * Mijoz yakunlangan buyurtmani baholaydi (1-5 yulduz) va izoh qoldiradi.
   */
  async createOrderReview(
    auth: AuthContext,
    orderId: string,
    input: { rating: number; comment?: string },
  ): Promise<OrderDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        customerId: true,
        storeId: true,
        courierId: true,
        status: true,
      },
    });

    if (!order || order.customerId !== auth.userId) {
      throw AppError.notFound('Buyurtma topilmadi');
    }

    if ((order.status as OrderStatus) !== OrderStatus.COMPLETED) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVALID_ORDER_TRANSITION,
        message: 'Faqat yetkazib berilgan (yakunlangan) buyurtmalarni baholash mumkin',
      });
    }

    await this.prisma.orderReview.upsert({
      where: { orderId },
      create: {
        orderId,
        customerId: auth.userId,
        storeId: order.storeId,
        courierId: order.courierId,
        rating: input.rating,
        comment: input.comment ?? null,
      },
      update: {
        rating: input.rating,
        comment: input.comment ?? null,
      },
    });

    const updatedOrder = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });

    return toOrderDto(updatedOrder, auth);
  }

  /**
   * Do'kon egasi uchun daromad statistikasi (Bugun, Oy, Yil), Mijozlar ro'yxati va Mijozlar fikri (Baholar, izohlar).
   */
  async getStoreAnalytics(auth: AuthContext) {
    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, "Siz do'kon egasi emassiz");
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const completedOrders = await this.prisma.order.findMany({
      where: {
        storeId,
        status: OrderStatus.COMPLETED,
      },
      select: {
        id: true,
        customerId: true,
        customer: {
          select: {
            firstName: true,
            lastName: true,
            phoneNumber: true,
          },
        },
        subtotalAmount: true,
        totalAmount: true,
        createdAt: true,
      },
    });

    let todayCount = 0;
    let todayRevenue = 0;
    let monthCount = 0;
    let monthRevenue = 0;
    let yearCount = 0;
    let yearRevenue = 0;

    const customerMap = new Map<
      string,
      { id: string; name: string; phone: string; orderCount: number; totalSpent: number }
    >();

    for (const o of completedOrders) {
      const rev = Number(o.subtotalAmount || o.totalAmount || 0);
      const orderDate = new Date(o.createdAt);

      if (orderDate >= startOfToday) {
        todayCount++;
        todayRevenue += rev;
      }
      if (orderDate >= startOfMonth) {
        monthCount++;
        monthRevenue += rev;
      }
      if (orderDate >= startOfYear) {
        yearCount++;
        yearRevenue += rev;
      }

      const cName = o.customer
        ? `${o.customer.firstName ?? ''} ${o.customer.lastName ?? ''}`.trim() || 'Mijoz'
        : 'Mijoz';
      const cPhone = o.customer?.phoneNumber ?? 'Noma\'lum';
      const key = o.customerId || cPhone;

      if (key) {
        const existing = customerMap.get(key);
        if (existing) {
          existing.orderCount++;
          existing.totalSpent += rev;
        } else {
          customerMap.set(key, {
            id: o.customerId || key,
            name: cName,
            phone: cPhone,
            orderCount: 1,
            totalSpent: rev,
          });
        }
      }
    }

    const reviews = await this.prisma.orderReview.findMany({
      where: { storeId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        rating: true,
        comment: true,
        createdAt: true,
        customer: {
          select: { firstName: true, lastName: true },
        },
      },
    });

    const totalRatingSum = reviews.reduce((acc, r) => acc + r.rating, 0);
    const averageRating = reviews.length > 0 ? (totalRatingSum / reviews.length).toFixed(1) : '0.0';

    return {
      today: { count: todayCount, revenue: todayRevenue.toString() },
      month: { count: monthCount, revenue: monthRevenue.toString() },
      year: { count: yearCount, revenue: yearRevenue.toString() },
      customers: Array.from(customerMap.values()),
      reviews: {
        averageRating,
        totalCount: reviews.length,
        items: reviews.map((r) => ({
          id: r.id,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.createdAt.toISOString(),
          customerName: [r.customer.firstName, r.customer.lastName].filter(Boolean).join(' ') || 'Mijoz',
        })),
      },
    };
  }

  /**
   * Kuryer uchun daromad statistikasi (Bugun, Oy, Yil).
   */
  async getCourierAnalytics(auth: AuthContext) {
    const courierId = auth.activeRole.courierId;
    if (!courierId) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, "Siz kuryer emassiz");
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const completedDeliveries = await this.prisma.order.findMany({
      where: {
        courierId,
        status: OrderStatus.COMPLETED,
      },
      select: {
        id: true,
        deliveryFee: true,
        updatedAt: true,
      },
    });

    let todayCount = 0;
    let todayEarnings = 0;
    let monthCount = 0;
    let monthEarnings = 0;
    let yearCount = 0;
    let yearEarnings = 0;

    for (const d of completedDeliveries) {
      const fee = Number(d.deliveryFee || 0);
      const deliveryDate = new Date(d.updatedAt);

      if (deliveryDate >= startOfToday) {
        todayCount++;
        todayEarnings += fee;
      }
      if (deliveryDate >= startOfMonth) {
        monthCount++;
        monthEarnings += fee;
      }
      if (deliveryDate >= startOfYear) {
        yearCount++;
        yearEarnings += fee;
      }
    }

    return {
      today: { count: todayCount, earnings: todayEarnings.toString() },
      month: { count: monthCount, earnings: monthEarnings.toString() },
      year: { count: yearCount, earnings: yearEarnings.toString() },
    };
  }
}
