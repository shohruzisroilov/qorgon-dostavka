import { Prisma, type PrismaClient } from '@prisma/client';
import {
  ACTIVE_ORDER_STATUSES,
  OrderStatus,
  RoleName,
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

/** Kuryer bir vaqtda nechta buyurtma olishi mumkin (MVP: bitta). */
const MAX_CONCURRENT_ORDERS = 1;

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

  async remove(auth: AuthContext, id: string, force = false): Promise<{ id: string }> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const courier = await this.prisma.courier.findUnique({
      where: { id },
      select: {
        id: true,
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

    // Buyurtma bo'lsa — har doim bloklanadi.
    const orderCount = await this.prisma.order.count({ where: { courierId: id } });
    if (orderCount > 0) {
      throw AppError.conflict(
        'Bu kuryerda buyurtmalar bor — o\'chirib bo\'lmaydi. Buning o\'rniga bloklang.',
      );
    }

    if (courier.balance) {
      // Balans musbat bo'lsa o'chirib bo'lmaydi — pul yo'qoladi.
      const amount = new Prisma.Decimal(courier.balance.amount);
      if (amount.greaterThan(0)) {
        throw AppError.conflict(
          `Bu kuryerning balansi ${amount.toString()} so'm — avval balansni nolga tushiring.`,
        );
      }

      const txCount = await this.prisma.balanceTransaction.count({
        where: { balanceId: courier.balance.id },
      });

      // Balans 0, lekin tranzaksiya tarixi bor va admin hali
      // tasdiqlagan emas — ogohlantirishga qaytamiz.
      if (txCount > 0 && !force) {
        throw AppError.conflict(
          'Bu kuryerda balans harakatlari bor — o\'chirib bo\'lmaydi. Buning o\'rniga bloklang.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (courier.balance) {
        // `force=true` da avval tranzaksiyalarni o'chiramiz,
        // keyin balansni, oxirida kuryerni.
        await tx.balanceTransaction.deleteMany({ where: { balanceId: courier.balance.id } });
        await tx.balance.delete({ where: { id: courier.balance.id } });
      }
      await tx.courier.delete({ where: { id } });
    });

    return { id };
  }
}
