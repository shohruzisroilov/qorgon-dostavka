import { Prisma, type PrismaClient } from '@prisma/client';
import {
  ACTIVE_ORDER_STATUSES,
  MAX_CONCURRENT_ORDERS,
  OrderStatus,
  RoleName,
  UserRoleStatus,
  type AuthContext,
  type PaginatedResult,
} from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { paginated, toPrismaPagination } from '../../shared/utils/pagination';

export interface CourierListItemDto {
  id: string;
  fullName: string;
  phoneNumber: string | null;
  vehicleType: string | null;
  status: string;
  isOnline: boolean;
  /** Hozir yetkazayotgan buyurtmalar soni. */
  activeOrderCount: number;
  /** Do'konchi shu kuryerga buyurtma bera oladimi. */
  isAvailable: boolean;
  /**
   * Balans (so'm). FAQAT admin ro'yxatida to'ldiriladi — do'konchi
   * kuryer tanlash oynasida boshqa kuryerning balansini KO'RMASLIGI
   * kerak, shuning uchun u yerda `undefined` (JSON'да umuman bo'lmaydi).
   */
  balance?: number | null;
}

export class CourierService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Kuryerlar ro'yxati — do'konchi kuryer tanlashi uchun.
   *
   * ══════════════════════════════════════════════════════════════════
   *  FILTR SERVERDA MAJBURIY
   *
   *  Do'konchi faqat O'Z MAHALLASIDAGI kuryerlarni ko'radi. Bu client
   *  filtri emas: aks holda do'konchi boshqa mahalladagi kuryerning
   *  telefon raqamini olishi mumkin bo'lardi.
   *
   *  "Band" kuryerlar ro'yxatda QOLADI, lekin `isAvailable: false`
   *  bilan — do'konchi kimlar ishlayotganini ko'rishi foydali, lekin
   *  tanlay olmaydi.
   * ══════════════════════════════════════════════════════════════════
   */
  /**
   * Kuryerlar ro'yxati.
   *
   * ══════════════════════════════════════════════════════════════════
   *  Ikki xil chaqiruvchi, ikki xil ehtiyoj
   *
   *  Do'konchi "kuryer biriktirish" oynasida FAQAT ishlashga tayyor
   *  kuryerlarni ko'rishi kerak. Admin esa boshqarish uchun
   *  BARCHASINI, jumladan bloklanganlarni ham.
   *
   *  Ilgari `status: 'ACTIVE'` qattiq yozilgan edi va ikkala
   *  chaqiruvchiga ham qo'llanardi. Oqibati: adminda kuryerni
   *  bloklash tugmasi bor edi, lekin bosilgach kuryer ro'yxatdan
   *  butunlay yo'qolardi — uni blokdan ochishning iloji qolmasdi.
   * ══════════════════════════════════════════════════════════════════
   */
  async listForAssignment(
    auth: AuthContext,
    query: {
      page: number;
      limit: number;
      onlineOnly?: boolean;
      search?: string;
      /** Berilmasa — barcha holatlar (admin ro'yxati uchun). */
      status?: 'ACTIVE' | 'INACTIVE';
      isOnline?: boolean;
      /**
       * `true` — faqat faol kuryerlar (biriktirish oynasi).
       * Admin ro'yxatida `false`.
       */
      activeOnly?: boolean;
      /**
       * Javobga balansni qo'shish. FAQAT admin ro'yxati `true` beradi —
       * do'konchi kuryer tanlash oynasida boshqa kuryer balansini
       * ko'rmasligi kerak.
       */
      includeBalance?: boolean;
    },
  ): Promise<PaginatedResult<CourierListItemDto>> {
    const neighborhoodId = auth.activeRole.neighborhoodId;

    if (!neighborhoodId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingiz mahallaga bog\'lanmagan',
        `user=${auth.userId} rol=${auth.activeRole.role}`,
      );
    }

    const where: Prisma.CourierWhereInput = { neighborhoodId };

    // Biriktirish oynasi: bloklangan kuryer taklif qilinmasin.
    if (query.activeOnly !== false) {
      where.status = 'ACTIVE';
    } else if (query.status) {
      where.status = query.status;
    }

    if (query.onlineOnly !== false) {
      where.isOnline = true;
    } else if (query.isOnline !== undefined) {
      where.isOnline = query.isOnline;
    }

    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { phoneNumber: { contains: query.search } },
      ];
    }

    const { skip, take } = toPrismaPagination(query);

    const [couriers, total] = await this.prisma.$transaction([
      this.prisma.courier.findMany({
        where,
        skip,
        take,
        orderBy: [{ isOnline: 'desc' }, { fullName: 'asc' }],
        select: {
          id: true,
          fullName: true,
          phoneNumber: true,
          vehicleType: true,
          status: true,
          isOnline: true,
          // Balans 1-1 relation — bitta join, arzon. DTO'ga esa faqat
          // `includeBalance` bo'lsa chiqadi (quyida).
          balance: { select: { amount: true } },
          // Bandlikni aniqlash uchun faol buyurtmalarni sanaymiz.
          // `_count` bitta so'rovda keladi — N+1 muammosi yo'q.
          _count: {
            select: {
              orders: {
                where: { status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } },
              },
            },
          },
        },
      }),
      this.prisma.courier.count({ where }),
    ]);

    return paginated(
      couriers.map((c) => ({
        id: c.id,
        fullName: c.fullName,
        phoneNumber: c.phoneNumber,
        vehicleType: c.vehicleType,
        status: c.status,
        isOnline: c.isOnline,
        activeOrderCount: c._count.orders,
        isAvailable: c.isOnline && c._count.orders < MAX_CONCURRENT_ORDERS,
        // Faqat admin balansni ko'radi; aks holda maydon umuman yo'q.
        ...(query.includeBalance
          ? { balance: Number(c.balance?.amount ?? 0) }
          : {}),
      })),
      { page: query.page, limit: query.limit, total },
    );
  }

  /**
   * Kuryerga buyurtma berish mumkinmi?
   *
   * Orders servisi `assign-courier` da chaqiradi. Tekshiruvlar
   * ATOMIK EMAS — ikki do'konchi bir kuryerni bir vaqtda tanlashi
   * mumkin. Bu qabul qilinadi: kuryer taklifni rad etishi mumkin,
   * va `MAX_CONCURRENT_ORDERS` cheklovi `accept` bosqichida qayta
   * tekshiriladi (u yerda tranzaksiya ichida).
   */
  async assertAssignable(params: {
    courierId: string;
    neighborhoodId: string;
  }): Promise<{ id: string; fullName: string }> {
    const courier = await this.prisma.courier.findUnique({
      where: { id: params.courierId },
      select: {
        id: true,
        fullName: true,
        status: true,
        isOnline: true,
        neighborhoodId: true,
        _count: {
          select: {
            orders: { where: { status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } } },
          },
        },
      },
    });

    if (!courier) throw AppError.notFound('Kuryer topilmadi');

    if (courier.neighborhoodId !== params.neighborhoodId) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.COURIER_UNAVAILABLE,
        message: 'Bu kuryer boshqa mahallada ishlaydi',
        internalDetail:
          `kuryer mahallasi=${courier.neighborhoodId}, buyurtma mahallasi=${params.neighborhoodId}`,
      });
    }

    if (courier.status !== 'ACTIVE') {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.COURIER_UNAVAILABLE,
        message: 'Bu kuryer hozir ishlamayapti',
        internalDetail: `courier=${courier.id} status=${courier.status}`,
      });
    }

    if (!courier.isOnline) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.COURIER_UNAVAILABLE,
        message: 'Kuryer hozir tarmoqda emas',
      });
    }

    if (courier._count.orders >= MAX_CONCURRENT_ORDERS) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.COURIER_UNAVAILABLE,
        message: 'Kuryer band — boshqa kuryerni tanlang',
        internalDetail: `courier=${courier.id} da ${courier._count.orders} ta faol buyurtma`,
      });
    }

    return { id: courier.id, fullName: courier.fullName };
  }

  /**
   * Kuryer o'z smenasini yoqadi/o'chiradi.
   *
   * Yoqish uchun ikki shart — do'konning "Ishni boshlash" i bilan
   * BIR XIL mantiq (`store.service.ts` → `startWork`):
   *   1. `Courier.status === ACTIVE` — admin ruxsat bergan
   *   2. Balans yetarli — har tugallangan buyurtmadan komissiya
   *      yechiladi, balans manfiyga tushmasligi uchun kirish
   *      darvozasida to'xtatamiz
   *
   * @param checkBalance Balans tekshiruvi. Servis `balanceService` ga
   *   to'g'ridan-to'g'ri bog'lanmasligi uchun tashqaridan beriladi —
   *   aks holda ikki servis bir-birini import qilib, aylanma
   *   bog'liqlik hosil bo'lardi.
   */
  async setOnline(
    auth: AuthContext,
    isOnline: boolean,
    checkBalance: (courierId: string) => Promise<{
      sufficient: boolean;
      amount: string;
      threshold: string;
    }>,
  ): Promise<{ isOnline: boolean }> {
    const courierId = auth.activeRole.courierId;

    if (!courierId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingiz kuryerga bog\'lanmagan',
        `user=${auth.userId}`,
      );
    }

    const courier = await this.prisma.courier.findUniqueOrThrow({
      where: { id: courierId },
      select: { status: true },
    });

    // Admin bloklagan kuryer o'zini yoqa olmaydi.
    if (isOnline && courier.status !== 'ACTIVE') {
      throw AppError.forbidden(
        ErrorCode.FORBIDDEN,
        'Hisobingiz to\'xtatilgan. Mahalla boshqaruvchisiga murojaat qiling.',
        `courier=${courierId} status=${courier.status}`,
      );
    }

    // Balans faqat YOQISHDA tekshiriladi. O'chirish har doim
    // ruxsat etiladi — balansi tugagan kuryerni smenada majburan
    // ushlab turish mantiqsiz bo'lardi.
    if (isOnline) {
      const balance = await checkBalance(courierId);

      if (!balance.sufficient) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.INSUFFICIENT_BALANCE,
          message: `Balansingizda pul yo'q (${balance.amount} / ${balance.threshold} so'm). Balansni to'ldirish uchun mahalla administratoriga murojaat qiling.`,
          internalDetail: `courier=${courierId} balans=${balance.amount} chegara=${balance.threshold}`,
        });
      }
    }

    // Faol yetkazish bor bo'lsa offline bo'lib bo'lmaydi.
    if (!isOnline) {
      const activeCount = await this.prisma.order.count({
        where: {
          courierId,
          status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] },
        },
      });

      if (activeCount > 0) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.CONFLICT,
          message: 'Avval joriy yetkazishni yakunlang',
          internalDetail: `courier=${courierId} da ${activeCount} ta faol buyurtma`,
        });
      }
    }

    await this.prisma.courier.update({
      where: { id: courierId },
      data: { isOnline, lastSeenAt: new Date() },
    });

    return { isOnline };
  }

  /**
   * Kuryer o'z profilini ko'radi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  Ma'lumot ADMIN yozuvidan (`Courier`) keladi — Telegram/o'zi
   *  kiritgan (`User`) emas. Do'kon `getMyStore` bilan bir xil qoida:
   *  mijozga ko'rinadigan nom/telefon SUPER_ADMIN kiritganidir va uni
   *  kuryer TAHRIRLAY OLMAYDI. Mini App profil ekrani aynan shuni
   *  ko'rsatadi.
   * ══════════════════════════════════════════════════════════════════
   */
  async getMyCourier(auth: AuthContext): Promise<{
    id: string;
    fullName: string;
    phoneNumber: string | null;
    vehicleType: string | null;
    status: string;
    isOnline: boolean;
    neighborhoodId: string;
    neighborhoodName: string;
    activeOrderCount: number;
  }> {
    const courierId = auth.activeRole.courierId;

    if (!courierId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingiz kuryerga bog\'lanmagan',
        `user=${auth.userId} rol=${auth.activeRole.role}`,
      );
    }

    const courier = await this.prisma.courier.findUniqueOrThrow({
      where: { id: courierId },
      select: {
        id: true,
        fullName: true,
        phoneNumber: true,
        vehicleType: true,
        status: true,
        isOnline: true,
        neighborhoodId: true,
        neighborhood: { select: { name: true } },
        _count: {
          select: {
            orders: { where: { status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } } },
          },
        },
      },
    });

    return {
      id: courier.id,
      fullName: courier.fullName,
      phoneNumber: courier.phoneNumber,
      vehicleType: courier.vehicleType,
      status: courier.status,
      isOnline: courier.isOnline,
      neighborhoodId: courier.neighborhoodId,
      neighborhoodName: courier.neighborhood.name,
      activeOrderCount: courier._count.orders,
    };
  }

  async create(
    auth: AuthContext,
    input: { fullName: string; vehicleType?: string; phoneNumber?: string; neighborhoodId: string },
  ): Promise<any> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (input.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizda kuryer qo\'shishingiz mumkin');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const courier = await tx.courier.create({
        data: {
          neighborhoodId: input.neighborhoodId,
          fullName: input.fullName,
          vehicleType: input.vehicleType ?? null,
          phoneNumber: input.phoneNumber ?? null,
          status: 'INACTIVE',
          createdByAdminId: auth.userId,
        },
      });

      await tx.balance.create({
        data: {
          courierId: courier.id,
          amount: new Prisma.Decimal(0),
          currency: 'UZS',
        },
      });

      return courier;
    });

    return created;
  }

  async update(
    auth: AuthContext,
    id: string,
    input: { fullName: string; vehicleType?: string; phoneNumber?: string },
  ): Promise<any> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const courier = await this.prisma.courier.findUnique({ where: { id } });
    if (!courier) throw AppError.notFound('Kuryer topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (courier.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi kuryerni tahrirlashingiz mumkin');
      }
    }

    const updated = await this.prisma.courier.update({
      where: { id },
      data: {
        fullName: input.fullName,
        vehicleType: input.vehicleType ?? null,
        phoneNumber: input.phoneNumber ?? null,
      },
    });

    return updated;
  }

  async updateStatus(
    auth: AuthContext,
    id: string,
    status: any,
  ): Promise<any> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const courier = await this.prisma.courier.findUnique({ where: { id } });
    if (!courier) throw AppError.notFound('Kuryer topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (courier.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi kuryerni tahrirlashingiz mumkin');
      }
    }

    const updated = await this.prisma.courier.update({
      where: { id },
      data: { status },
    });

    return updated;
  }

  /**
   * Kuryerni bazadan o'chiradi.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  `force` — HAQIQATAN majburiy.
   *
   *  Ilgari buyurtma soni 0 dan katta bo'lsa o'chirish `force` ga
   *  QARAMASDAN bloklanardi. Amalda esa ishlagan har qanday kuryerda
   *  buyurtma bo'ladi, ya'ni ularni umuman o'chirib bo'lmasdi:
   *  admin panelidagi "majburan o'chirish" tugmasi bosilardi va
   *  aynan o'sha xato qaytardi.
   *
   *  Endi to'siqlar BITTA xabarda yig'iladi (do'kon o'chirish bilan
   *  bir xil naqsh) va `force` ularning hammasini o'tadi.
   * ══════════════════════════════════════════════════════════════════════
   *
   * Buyurtmalar O'CHIRILMAYDI: ular mijoz va do'konga ham tegishli va
   * ularning tarixidan yo'qolishi kerak emas. `Order.courierId` FK'da
   * `SetNull` — kuryer o'chganda yozuv qoladi, faqat kuryeri bo'shaydi.
   */
  async remove(auth: AuthContext, id: string, force = false): Promise<{ id: string }> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const courier = await this.prisma.courier.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        neighborhoodId: true,
        balance: { select: { id: true, amount: true } },
      },
    });
    if (!courier) throw AppError.notFound('Kuryer topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (courier.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi kuryerni o\'chirishingiz mumkin');
      }
    }

    const [orderCount, activeOrders, txCount] = await Promise.all([
      this.prisma.order.count({ where: { courierId: id } }),
      this.prisma.order.findMany({
        where: { courierId: id, status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } },
        select: { id: true, status: true },
      }),
      courier.balance
        ? this.prisma.balanceTransaction.count({ where: { balanceId: courier.balance.id } })
        : Promise.resolve(0),
    ]);

    const balanceAmount = courier.balance ? new Prisma.Decimal(courier.balance.amount) : null;

    if (!force) {
      // To'sqinliklarni BITTA xabarda yig'ib qaytaramiz: admin bir
      // marta tasdiqlaydi, har bir sabab uchun alohida emas.
      const blockers: string[] = [];
      if (orderCount > 0) {
        blockers.push(
          activeOrders.length > 0
            ? `${orderCount} ta buyurtma (${activeOrders.length} tasi hali yakunlanmagan)`
            : `${orderCount} ta buyurtma`,
        );
      }
      if (balanceAmount && !balanceAmount.isZero()) {
        blockers.push(`${balanceAmount.toString()} so'mlik balans`);
      }
      if (txCount > 0) {
        blockers.push(`${txCount} ta balans harakati`);
      }

      if (blockers.length > 0) {
        throw AppError.conflict(
          `Bu kuryerda ${blockers.join(', ')} bor. Davom etilsa buyurtmalar kuryersiz qoladi` +
            (activeOrders.length > 0 ? ', yakunlanmaganlari do\'konga qaytariladi' : '') +
            ', balans tarixi esa o\'chib ketadi va tiklab bo\'lmaydi.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      // Yakunlanmagan buyurtmalar do'konga QAYTARILADI. Kuryeri
      // o'chirilgan buyurtma `IN_PROGRESS` holatida qolsa, uni hech kim
      // yakunlay olmasdi: mijoz "Yo'lda" yozuvini abadiy ko'rib turardi.
      // `STORE_ACCEPTED` — do'kon "Kuryer chaqirish" tugmasini qayta
      // bosishi mumkin bo'lgan holat (muddat tugaganda fon vazifasi ham
      // buyurtmalarni aynan shu holatga qaytaradi).
      for (const order of activeOrders) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.STORE_ACCEPTED,
            courierId: null,
            expiresAt: null,
            courierSearchFailedAt: null,
          },
        });

        await tx.orderStatusHistory.create({
          data: {
            orderId: order.id,
            fromStatus: order.status,
            toStatus: OrderStatus.STORE_ACCEPTED,
            changedByUserId: auth.userId,
            note: `Kuryer (${courier.fullName}) tizimdan o'chirildi — buyurtma do'konga qaytarildi.`,
          },
        });
      }

      // Roli MIJOZGA qaytadi. `UserRole.courierId` FK'da SetNull:
      // yozuvning o'zi qoladi, ya'ni kuryersiz COURIER paydo bo'lardi —
      // bunday odam ilovaga kirsa `/couriers/me` dan xato olardi.
      const customerRole = await tx.role.findUnique({
        where: { name: RoleName.CUSTOMER },
        select: { id: true },
      });
      if (customerRole) {
        await tx.userRole.updateMany({
          where: { courierId: id },
          data: {
            roleId: customerRole.id,
            courierId: null,
            status: UserRoleStatus.ACTIVE,
            suspendedAt: null,
          },
        });
      }

      if (courier.balance) {
        // Avval tranzaksiyalar (`balanceId` Restrict), keyin balans,
        // oxirida kuryer.
        await tx.balanceTransaction.deleteMany({ where: { balanceId: courier.balance.id } });
        await tx.balance.delete({ where: { id: courier.balance.id } });
      }

      await tx.courier.delete({ where: { id } });

      // Majburiy o'chirish moliyaviy tarixni yo'q qiladi — kim, qachon
      // va nimani o'chirgani hech bo'lmasa audit jurnalida qolsin.
      if (force) {
        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            action: 'COURIER_FORCE_DELETED',
            entityType: 'Courier',
            entityId: id,
            neighborhoodId: courier.neighborhoodId,
            metadata: {
              fullName: courier.fullName,
              orderCount,
              activeOrderCount: activeOrders.length,
              balanceTransactionCount: txCount,
              balanceAmount: balanceAmount?.toString() ?? null,
            },
          },
        });
      }
    });

    return { id };
  }
}
