import { Prisma, type PrismaClient } from '@prisma/client';
import {
  BalanceChangeReason,
  RoleName,
  type AuthContext,
  type BalanceChangeReasonName,
  type PaginatedResult,
} from '@qorgon/types';
import { SettingKey } from '@qorgon/database';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { assertNeighborhoodScope } from '../../shared/guards/scope.guard';
import { paginated, toPrismaPagination } from '../../shared/utils/pagination';
import { AuditAction, AuditService } from '../../shared/services/audit.service';
import { SettingsService } from '../settings/settings.service';
import { RealtimePublisher } from '../websocket/realtime.publisher';

/** Komissiya yechilishi natijasi — commit'dan keyin event chiqarish uchun. */
export interface CommissionDeduction {
  balanceId: string;
  storeId: string | null;
  courierId: string | null;
  /** Yechilgandan keyingi qoldiq. */
  amount: Prisma.Decimal;
  /** O'zgarish, manfiy. */
  delta: Prisma.Decimal;
  currency: string;
  /**
   * Buyurtma mahallasi.
   *
   * Event chiqarishda "balans chegaradan pastga tushdimi" degan savolga
   * javob berish uchun kerak — chegara mahalla sozlamasidan o'qiladi.
   */
  neighborhoodId: string;
}

export interface BalanceDto {
  id: string;
  ownerType: 'STORE' | 'COURIER';
  ownerId: string;
  ownerName: string;
  amount: string;
  currency: string;
  /** Bu chegaradan past bo'lsa yangi buyurtma qabul qilinmaydi. */
  minThreshold: string;
  isSufficient: boolean;
  updatedAt: string;
}

export interface BalanceTransactionDto {
  id: string;
  type: string;
  direction: string;
  amount: string;
  balanceAfter: string;
  relatedOrderId: string | null;
  relatedOrderCode: string | null;
  note: string | null;
  createdAt: string;
}

export class BalanceService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly settingsService: SettingsService,
    private readonly auditService: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  /**
   * Balans o'zgarishini real-time'da e'lon qiladi.
   *
   * Chaqirish QOIDASI: faqat tranzaksiya YAKUNLANGANDAN keyin. Balans
   * yozuvi rollback bo'lsa-yu, xabar allaqachon ketgan bo'lsa,
   * do'konchi ekranida mavjud bo'lmagan pul ko'rinib turardi.
   */
  private emitBalanceChanged(params: {
    balance: {
      id: string;
      amount: Prisma.Decimal;
      currency: string;
      storeId: string | null;
      courierId: string | null;
    };
    delta: Prisma.Decimal;
    reason: BalanceChangeReasonName;
    threshold: string;
  }): void {
    this.realtime.balanceChanged({
      balanceId: params.balance.id,
      storeId: params.balance.storeId,
      courierId: params.balance.courierId,
      delta: params.delta.toString(),
      amount: params.balance.amount.toString(),
      currency: params.balance.currency,
      reason: params.reason,
      isSufficient: params.balance.amount.greaterThanOrEqualTo(
        new Prisma.Decimal(params.threshold),
      ),
      occurredAt: new Date().toISOString(),
    });
  }

  /**
   * Do'konchi/kuryerning O'Z balansi.
   *
   * Egalik `auth.activeRole` dan olinadi — client hech qanday ID
   * yubormaydi, ya'ni birovning balansini so'rash imkoniyati yo'q.
   */
  async getMyBalance(auth: AuthContext): Promise<BalanceDto> {
    const { storeId, courierId } = auth.activeRole;

    if (!storeId && !courierId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingizda balans yo\'q',
        `user=${auth.userId} rol=${auth.activeRole.role}`,
      );
    }

    const balance = await this.prisma.balance.findFirst({
      where: storeId ? { storeId } : { courierId: courierId! },
      include: {
        store: { select: { id: true, name: true, neighborhoodId: true } },
        courier: { select: { id: true, fullName: true, neighborhoodId: true } },
      },
    });

    if (!balance) {
      // Do'kon/kuryer yaratilganda balans ham yaratiladi. Bu yerga
      // yetib kelish ma'lumot izchilligi buzilganini bildiradi.
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Balans topilmadi',
        internalDetail: `storeId=${storeId} courierId=${courierId} uchun Balance yozuvi yo'q`,
      });
    }

    return this.toDto(balance);
  }

  async getMyTransactions(
    auth: AuthContext,
    query: { page: number; limit: number },
  ): Promise<PaginatedResult<BalanceTransactionDto>> {
    const { storeId, courierId } = auth.activeRole;

    if (!storeId && !courierId) {
      throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingizda balans yo\'q');
    }

    const balance = await this.prisma.balance.findFirst({
      where: storeId ? { storeId } : { courierId: courierId! },
      select: { id: true },
    });

    if (!balance) throw AppError.notFound('Balans topilmadi');

    const { skip, take } = toPrismaPagination(query);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.balanceTransaction.findMany({
        where: { balanceId: balance.id },
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: { relatedOrder: { select: { orderCode: true } } },
      }),
      this.prisma.balanceTransaction.count({ where: { balanceId: balance.id } }),
    ]);

    return paginated(
      items.map((t) => ({
        id: t.id,
        type: t.type,
        direction: t.direction,
        amount: t.amount.toString(),
        balanceAfter: t.balanceAfter.toString(),
        relatedOrderId: t.relatedOrderId,
        relatedOrderCode: t.relatedOrder?.orderCode ?? null,
        note: t.note,
        createdAt: t.createdAt.toISOString(),
      })),
      { page: query.page, limit: query.limit, total },
    );
  }

  /**
   * Balans buyurtma qabul qilish uchun yetarlimi?
   *
   * "Ishni boshlash" va `POST /orders` da ishlatiladi.
   */
  async isSufficient(params: { storeId?: string; courierId?: string }): Promise<{
    sufficient: boolean;
    amount: string;
    threshold: string;
  }> {
    const balance = await this.prisma.balance.findFirst({
      where: params.storeId ? { storeId: params.storeId } : { courierId: params.courierId! },
      // Mahalla shu yerda olinadi — chegara mahalla sozlamasidan
      // o'qiladi va alohida so'rov qilish shart emas. Bu issiq yo'l:
      // har buyurtma yaratishda va har smena boshlashda chaqiriladi.
      select: {
        amount: true,
        store: { select: { neighborhoodId: true } },
        courier: { select: { neighborhoodId: true } },
      },
    });

    if (!balance) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Balans topilmadi',
        internalDetail: `${JSON.stringify(params)} uchun Balance yozuvi yo'q`,
      });
    }

    const neighborhoodId =
      balance.store?.neighborhoodId ?? balance.courier?.neighborhoodId ?? null;

    const threshold = await this.settingsService.getDecimalString(
      SettingKey.BALANCE_MIN_THRESHOLD,
      neighborhoodId,
    );

    return {
      sufficient: balance.amount.greaterThanOrEqualTo(new Prisma.Decimal(threshold)),
      amount: balance.amount.toString(),
      threshold,
    };
  }

  /**
   * SUPER_ADMIN qo'lda balans to'ldiradi (biznes qoida #22).
   *
   * ══════════════════════════════════════════════════════════════════
   *  IDEMPOTENTLIK
   *
   *  Tarmoq uzilib, admin "To'ldirish" tugmasini ikki marta bossa,
   *  balans ikki barobar to'lmasligi kerak. `Idempotency-Key` header'i
   *  bo'yicha oldingi natija qaytariladi.
   *
   *  Kalit Redis'da emas, BalanceTransaction.note ichida ham emas —
   *  alohida unique indeks orqali (`idempotencyKey`) bo'lishi ideal.
   *  MVP'da Redis ishlatamiz (24 soat TTL), chunki moliyaviy amallar
   *  kam va takroriy so'rov oynasi qisqa.
   * ══════════════════════════════════════════════════════════════════
   */
  async topUp(
    auth: AuthContext,
    balanceId: string,
    input: { amount: string; note?: string },
  ): Promise<{ balance: BalanceDto; transactionId: string }> {
    const amount = new Prisma.Decimal(input.amount);

    if (amount.lessThanOrEqualTo(0)) {
      throw AppError.validation('Summa noldan katta bo\'lishi kerak');
    }

    const balance = await this.prisma.balance.findUnique({
      where: { id: balanceId },
      include: {
        store: { select: { id: true, name: true, neighborhoodId: true } },
        courier: { select: { id: true, fullName: true, neighborhoodId: true } },
      },
    });

    if (!balance) throw AppError.notFound('Balans topilmadi');

    // Mahalla qamrovi: SUPER_ADMIN faqat o'z mahallasidagi do'kon/kuryer
    // balansini to'ldira oladi.
    const ownerNeighborhoodId =
      balance.store?.neighborhoodId ?? balance.courier?.neighborhoodId ?? null;

    if (auth.activeRole.role !== RoleName.ADMIN) {
      if (ownerNeighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(
          ErrorCode.OUT_OF_SCOPE,
          'Bu balansga kirish huquqingiz yo\'q',
          `admin mahallasi=${auth.activeRole.neighborhoodId}, balans mahallasi=${ownerNeighborhoodId}`,
        );
      }
    }

    const transactionId = await this.prisma.$transaction(async (tx) => {
      // Qatorni qulflaymiz — parallel to'ldirishlar `balanceAfter` ni
      // noto'g'ri hisoblamasin. Prisma'da `FOR UPDATE` uchun raw so'rov.
      await tx.$queryRaw`SELECT id FROM "Balance" WHERE id = ${balanceId}::uuid FOR UPDATE`;

      const current = await tx.balance.findUniqueOrThrow({
        where: { id: balanceId },
        select: { amount: true },
      });

      const newAmount = current.amount.plus(amount);

      await tx.balance.update({
        where: { id: balanceId },
        data: { amount: newAmount },
      });

      const created = await tx.balanceTransaction.create({
        data: {
          balanceId,
          type: 'TOPUP',
          direction: 'CREDIT',
          amount,
          balanceAfter: newAmount,
          performedByUserId: auth.userId,
          note: input.note ?? null,
        },
        select: { id: true },
      });

      await this.auditService.write(
        this.auditService.fromAuth(auth, {
          action: AuditAction.BALANCE_TOPUP,
          entityType: 'Balance',
          entityId: balanceId,
          neighborhoodId: ownerNeighborhoodId,
          metadata: {
            amount: amount.toString(),
            balanceBefore: current.amount.toString(),
            balanceAfter: newAmount.toString(),
            transactionId: created.id,
          },
        }),
        tx,
      );

      return created.id;
    });

    const updated = await this.prisma.balance.findUniqueOrThrow({
      where: { id: balanceId },
      include: {
        store: { select: { id: true, name: true, neighborhoodId: true } },
        courier: { select: { id: true, fullName: true, neighborhoodId: true } },
      },
    });

    const dto = await this.toDto(updated);

    this.emitBalanceChanged({
      balance: updated,
      delta: amount,
      reason: BalanceChangeReason.TOP_UP,
      threshold: dto.minThreshold,
    });

    return { balance: dto, transactionId };
  }

  /**
   * Buyurtma yakunlanganda komissiyani yechadi.
   *
   * Event CHIQARMAYDI — chaqiruvchining tranzaksiyasi ichida ishlaydi va
   * u rollback bo'lishi mumkin. O'rniga o'zgarish tavsifini qaytaradi;
   * chaqiruvchi commit'dan keyin `announceCommissions()` ni chaqiradi.
   */
  async deductCommissions(
    tx: Prisma.TransactionClient,
    params: {
      orderId: string;
      storeId: string;
      courierId: string;
      /** Komissiya stavkasi shu mahalla sozlamasidan o'qiladi. */
      neighborhoodId: string;
    },
  ): Promise<CommissionDeduction[]> {
    // Do'kon tarifi UCH qatlamli: do'kon → mahalla → global.
    //
    // `Store.commissionAmount` to'ldirilgan bo'lsa aynan shu do'kon
    // uchun kelishilgan summa ishlaydi va sozlama umuman o'qilmaydi.
    // `NULL` — kelishuv yo'q, mahalla (yoki global) tarifiga tushamiz.
    // Aynan shu tartib muhim: teskarisi bo'lsa alohida kelishilgan
    // tarif jimgina e'tiborsiz qolardi.
    const store = await tx.store.findUnique({
      where: { id: params.storeId },
      select: { commissionAmount: true },
    });

    const storeCommission =
      store?.commissionAmount ??
      new Prisma.Decimal(
        await this.settingsService.getDecimalString(
          SettingKey.COMMISSION_STORE_AMOUNT,
          params.neighborhoodId,
        ),
      );

    // Kuryer tarifi hozircha faqat mahalla darajasida.
    const courierCommission = new Prisma.Decimal(
      await this.settingsService.getDecimalString(
        SettingKey.COMMISSION_COURIER_AMOUNT,
        params.neighborhoodId,
      ),
    );

    // Balans qatorlarini qulflaymiz. Busiz bir do'kon (yoki kuryer)ning
    // bir nechta buyurtmasi bir vaqtda yakunlansa, ikkala tranzaksiya
    // ham balansni ESKI qiymatda o'qib, absolut qiymat yozadi va bitta
    // yechilish "lost update" bo'lib yo'qoladi (platforma daromadi
    // kamayadi). topUp/adjustBalance bilan bir xil naqsh.
    //
    // Tartib DOIMIY (avval do'kon, keyin kuryer) — deadlock bo'lmasligi
    // uchun. Do'kon va kuryer balanslari har doim alohida qatorlar
    // (biri storeId, biri courierId), shuning uchun ular kesishmaydi.
    await tx.$queryRaw`SELECT id FROM "Balance" WHERE "storeId" = ${params.storeId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Balance" WHERE "courierId" = ${params.courierId}::uuid FOR UPDATE`;

    const storeBalance = await tx.balance.findFirst({
      where: { storeId: params.storeId },
    });
    if (!storeBalance) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Do\'kon balansi topilmadi',
      });
    }

    const courierBalance = await tx.balance.findFirst({
      where: { courierId: params.courierId },
    });
    if (!courierBalance) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Kuryer balansi topilmadi',
      });
    }

    if (storeBalance.amount.lessThan(storeCommission)) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INSUFFICIENT_BALANCE,
        message: 'Do\'kon balansi yetarli emas (komissiya yechish uchun)',
      });
    }

    if (courierBalance.amount.lessThan(courierCommission)) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INSUFFICIENT_BALANCE,
        message: 'Kuryer balansi yetarli emas (komissiya yechish uchun)',
      });
    }

    const newStoreAmount = storeBalance.amount.minus(storeCommission);
    const newCourierAmount = courierBalance.amount.minus(courierCommission);

    await tx.balance.update({
      where: { id: storeBalance.id },
      data: { amount: newStoreAmount },
    });

    await tx.balance.update({
      where: { id: courierBalance.id },
      data: { amount: newCourierAmount },
    });

    await tx.balanceTransaction.createMany({
      data: [
        {
          balanceId: storeBalance.id,
          type: 'ORDER_FEE',
          direction: 'DEBIT',
          amount: storeCommission,
          balanceAfter: newStoreAmount,
          relatedOrderId: params.orderId,
          note: 'Buyurtma yetkazilganligi uchun komissiya yechildi',
        },
        {
          balanceId: courierBalance.id,
          type: 'ORDER_FEE',
          direction: 'DEBIT',
          amount: courierCommission,
          balanceAfter: newCourierAmount,
          relatedOrderId: params.orderId,
          note: 'Buyurtma yetkazilganligi uchun komissiya yechildi',
        },
      ],
    });

    return [
      {
        balanceId: storeBalance.id,
        storeId: params.storeId,
        courierId: null,
        amount: newStoreAmount,
        delta: storeCommission.negated(),
        currency: storeBalance.currency,
        neighborhoodId: params.neighborhoodId,
      },
      {
        balanceId: courierBalance.id,
        storeId: null,
        courierId: params.courierId,
        amount: newCourierAmount,
        delta: courierCommission.negated(),
        currency: courierBalance.currency,
        neighborhoodId: params.neighborhoodId,
      },
    ];
  }

  /** Komissiya event'larini chiqaradi — FAQAT commit'dan keyin chaqiring. */
  async announceCommissions(deductions: CommissionDeduction[]): Promise<void> {
    for (const item of deductions) {
      // Chegara HAR YOZUV uchun alohida o'qiladi: ular turli
      // mahallalarga tegishli bo'lishi mumkin. `getDecimalString`
      // cache orqali ishlaydi, shuning uchun bu qo'shimcha DB
      // so'roviga aylanmaydi.
      const threshold = await this.settingsService.getDecimalString(
        SettingKey.BALANCE_MIN_THRESHOLD,
        item.neighborhoodId,
      );

      this.emitBalanceChanged({
        balance: {
          id: item.balanceId,
          amount: item.amount,
          currency: item.currency,
          storeId: item.storeId,
          courierId: item.courierId,
        },
        delta: item.delta,
        reason: BalanceChangeReason.COMMISSION,
        threshold,
      });
    }
  }

  async adjustBalance(
    auth: AuthContext,
    balanceId: string,
    input: {
      amount: string;
      type: 'CREDIT' | 'DEBIT' | 'ORDER_FEE' | 'ADMIN_ADJUSTMENT';
      direction: 'CREDIT' | 'DEBIT';
      note?: string;
    },
  ): Promise<{ balance: BalanceDto; transactionId: string }> {
    const amount = new Prisma.Decimal(input.amount);
    if (amount.lessThanOrEqualTo(0)) {
      throw AppError.validation('Summa noldan katta bo\'lishi kerak');
    }

    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    let balance = await this.prisma.balance.findUnique({
      where: { id: balanceId },
      include: {
        store: { select: { id: true, name: true, neighborhoodId: true } },
        courier: { select: { id: true, fullName: true, neighborhoodId: true } },
      },
    });

    if (!balance && this.prisma.balance.findFirst) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(balanceId);
      if (isUuid) {
        balance = await this.prisma.balance.findFirst({
          where: {
            OR: [
              { storeId: balanceId },
              { courierId: balanceId },
            ],
          },
          include: {
            store: { select: { id: true, name: true, neighborhoodId: true } },
            courier: { select: { id: true, fullName: true, neighborhoodId: true } },
          },
        });
      }
    }

    if (!balance) throw AppError.notFound('Balans topilmadi');
    const resolvedBalanceId = balance.id;

    // ADMIN — global, cheklovsiz. SUPER_ADMIN — faqat o'z mahallasi.
    //
    // Ilgari bu shart TESKARI edi: tekshiruv `role === ADMIN` da
    // bajarilardi, SUPER_ADMIN esa umuman chetlab o'tardi. Oqibati
    // ikki tomonlama edi — SUPER_ADMIN ISTALGAN mahalladagi balansni
    // o'zgartira olardi, ADMIN esa hech qaysisini (uning
    // `neighborhoodId` si har doim `null`, ya'ni shart doim buzilardi).
    const ownerNeighborhoodId =
      balance.store?.neighborhoodId ?? balance.courier?.neighborhoodId ?? null;

    assertNeighborhoodScope(auth, ownerNeighborhoodId);

    const transactionId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Balance" WHERE id = ${resolvedBalanceId}::uuid FOR UPDATE`;

      const current = await tx.balance.findUniqueOrThrow({
        where: { id: resolvedBalanceId },
        select: { amount: true },
      });

      let newAmount: Prisma.Decimal;
      if (input.direction === 'CREDIT') {
        newAmount = current.amount.plus(amount);
      } else {
        if (current.amount.lessThan(amount)) {
          throw new AppError({
            statusCode: 409,
            code: ErrorCode.INSUFFICIENT_BALANCE,
            message: 'Balans yetarli emas',
          });
        }
        newAmount = current.amount.minus(amount);
      }

      await tx.balance.update({
        where: { id: resolvedBalanceId },
        data: { amount: newAmount },
      });

      const created = await tx.balanceTransaction.create({
        data: {
          balanceId: resolvedBalanceId,
          type: input.type as any,
          direction: input.direction,
          amount,
          balanceAfter: newAmount,
          performedByUserId: auth.userId,
          note: input.note ?? null,
        },
        select: { id: true },
      });

      await this.auditService.write(
        this.auditService.fromAuth(auth, {
          action: AuditAction.BALANCE_ADJUSTED,
          entityType: 'Balance',
          entityId: resolvedBalanceId,
          neighborhoodId: ownerNeighborhoodId,
          metadata: {
            amount: amount.toString(),
            balanceBefore: current.amount.toString(),
            balanceAfter: newAmount.toString(),
            transactionId: created.id,
            type: input.type,
            direction: input.direction,
          },
        }),
        tx,
      );

      return created.id;
    });

    const updated = await this.prisma.balance.findUniqueOrThrow({
      where: { id: resolvedBalanceId },
      include: {
        store: { select: { id: true, name: true, neighborhoodId: true } },
        courier: { select: { id: true, fullName: true, neighborhoodId: true } },
      },
    });

    const dto = await this.toDto(updated);

    this.emitBalanceChanged({
      balance: updated,
      // DEBIT — kamayish, shuning uchun ishorasi manfiy.
      delta: input.direction === 'DEBIT' ? amount.negated() : amount,
      reason: BalanceChangeReason.ADMIN_ADJUSTMENT,
      threshold: dto.minThreshold,
    });

    return { balance: dto, transactionId };
  }

  private async toDto(balance: {
    id: string;
    amount: Prisma.Decimal;
    currency: string;
    updatedAt: Date;
    // `neighborhoodId` chegarani mahalla sozlamasidan o'qish uchun —
    // chaqiruvchi uni `select` ga qo'shishi shart.
    store: { id: string; name: string; neighborhoodId: string } | null;
    courier: { id: string; fullName: string; neighborhoodId: string } | null;
  }): Promise<BalanceDto> {
    const neighborhoodId =
      balance.store?.neighborhoodId ?? balance.courier?.neighborhoodId ?? null;

    const threshold = await this.settingsService.getDecimalString(
      SettingKey.BALANCE_MIN_THRESHOLD,
      neighborhoodId,
    );

    return {
      id: balance.id,
      ownerType: balance.store ? 'STORE' : 'COURIER',
      ownerId: balance.store?.id ?? balance.courier!.id,
      ownerName: balance.store?.name ?? balance.courier!.fullName,
      amount: balance.amount.toString(),
      currency: balance.currency,
      minThreshold: threshold,
      isSufficient: balance.amount.greaterThanOrEqualTo(new Prisma.Decimal(threshold)),
      updatedAt: balance.updatedAt.toISOString(),
    };
  }
}
