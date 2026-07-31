import { Prisma, type PrismaClient } from '@prisma/client';
import {
  ACTIVE_ORDER_STATUSES,
  OrderStatus,
  RoleName,
  StoreStatus,
  type AuthContext,
  type PaginatedResult,
  type StoreDetailDto,
  type StoreListItemDto,
} from '@qorgon/types';
import type { ListStoresQuery } from '@qorgon/shared';
import { STORE_SORT_FIELDS } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { paginated, parseSort, toPrismaPagination } from '../../shared/utils/pagination';
import { UserService } from '../users/user.service';
import { StoreImageService } from './store-image.service';

const STORE_SELECT = {
  id: true,
  name: true,
  category: true,
  status: true,
  phoneNumber: true,
  address: true,
  neighborhoodId: true,
  isOpen: true,
  imageUrl: true,
} satisfies Prisma.StoreSelect;

/**
 * Do'konning alohida komissiyasi — faqat admin/super-admin ko'radigan
 * maydon. `balance` bilan bir xil qoida: mijozga chiqmaydi.
 */
function commissionForAdmin(
  isAdminView: boolean,
  value: Prisma.Decimal | null,
): { commissionAmount?: string | null } {
  return isAdminView ? { commissionAmount: value?.toString() ?? null } : {};
}

/**
 * Admin YOZUV amallarining (`create`/`update`/`updateImage`/`updateStatus`)
 * javobi.
 *
 * To'rt joyda bir xil ob'ekt qo'lda yig'ilardi — yangi maydon qo'shilganda
 * birortasida unutilsa, admin panel saqlagandan keyin eski qiymatni
 * ko'rsatib turardi. Shuning uchun bitta joyga yig'ildi.
 *
 * `neighborhoodName` bo'sh: bu amallar mahallani join qilmaydi (admin
 * panel mahalla nomini ro'yxatdan biladi). Komissiya esa har doim
 * qaytadi — bu yo'llarga faqat admin/super-admin kira oladi.
 */
function toWrittenStoreDto(store: {
  id: string;
  name: string;
  category: string | null;
  status: string;
  phoneNumber: string | null;
  address: string | null;
  neighborhoodId: string;
  isOpen: boolean;
  imageUrl: string | null;
  commissionAmount: Prisma.Decimal | null;
  createdAt: Date;
}): StoreDetailDto {
  return {
    id: store.id,
    name: store.name,
    category: store.category,
    status: store.status as StoreStatus,
    phoneNumber: store.phoneNumber,
    address: store.address,
    neighborhoodId: store.neighborhoodId,
    isOpen: store.isOpen,
    imageUrl: store.imageUrl,
    commissionAmount: store.commissionAmount?.toString() ?? null,
    neighborhoodName: '',
    createdAt: store.createdAt.toISOString(),
  };
}

export class StoreService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly userService: UserService,
    private readonly storeImageService: StoreImageService,
  ) {}

  /**
   * Do'konlar ro'yxati — rolga qarab qamrov o'zgaradi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  QAMROV MANTIQI (biznes qoida #14)
   *
   *  CUSTOMER     → faqat O'Z mahallasidagi ACTIVE do'konlar (`status`
   *                 filtri E'TIBORGA OLINMAYDI — bloklangan/faolsiz
   *                 do'konni mijoz hech qachon ko'rmaydi). `isOpen`
   *                 esa BOSHQA narsa — do'konchining kunlik "ish/dam"
   *                 belgisi. Yopiq bo'lsa ham ro'yxatda ko'rinadi
   *                 (`isOpen: false` bilan), faqat buyurtma bera
   *                 olmaydi — `assertOrderable` buni serverda alohida
   *                 tekshiradi.
   *  STORE_OWNER  → o'z mahallasidagi hammasi (kuryer/hamkorlarni ko'rish)
   *  COURIER      → o'z mahallasidagi hammasi
   *  SUPER_ADMIN  → o'z mahallasidagi hammasi, har qanday status
   *  ADMIN        → global
   * ══════════════════════════════════════════════════════════════════
   */
  async list(
    auth: AuthContext,
    query: ListStoresQuery,
  ): Promise<PaginatedResult<StoreListItemDto>> {
    const where: Prisma.StoreWhereInput = {};
    const role = auth.activeRole.role;

    if (role === RoleName.ADMIN) {
      // Global. Client so'ragan mahalla filtri qo'llanadi.
      if (query.neighborhoodId) where.neighborhoodId = query.neighborhoodId;
      if (query.status) where.status = query.status;
    } else if (role === RoleName.CUSTOMER) {
      // Mahalla mijoz rolidan olinadi — client yuborgani E'TIBORSIZ.
      where.neighborhoodId = this.userService.requireCustomerNeighborhood(auth);
      // Faqat admin ruxsat bergan do'konlar. `isOpen` bu yerda
      // FILTRLANMAYDI — yopiq do'kon ham ro'yxatda ko'rinsin, mijoz
      // "yopiq" degan yorliqni o'zi ko'rsin. `status` query parametri
      // e'tiborsiz.
      where.status = StoreStatus.ACTIVE;
    } else {
      const neighborhoodId = auth.activeRole.neighborhoodId;
      if (!neighborhoodId) {
        throw AppError.forbidden(
          ErrorCode.OUT_OF_SCOPE,
          'Rolingiz mahallaga bog\'lanmagan',
          `user=${auth.userId} rol=${role}`,
        );
      }
      where.neighborhoodId = neighborhoodId;
      if (query.status) where.status = query.status;
    }

    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }
    if (query.category) {
      where.category = query.category;
    }
    if (query.isOpen !== undefined) {
      where.isOpen = query.isOpen;
    }

    const { skip, take } = toPrismaPagination(query);
    const orderBy = parseSort(query.sort, STORE_SORT_FIELDS, {
      field: 'name',
      direction: 'asc',
    });

    // Balans va komissiyani FAQAT admin/super-admin ko'radi. Mijoz do'kon
    // ro'yxatida bu maydonlar umuman bo'lmaydi — balans sir, komissiya esa
    // do'konlar o'rtasida turlicha bo'lishi mumkin.
    const isAdminView = role === RoleName.ADMIN || role === RoleName.SUPER_ADMIN;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.store.findMany({
        where,
        skip,
        take,
        orderBy,
        // Balans 1-1 relation — bitta arzon join. Maydonlarni chiqarish
        // esa quyida `isAdminView` bilan boshqariladi.
        select: {
          ...STORE_SELECT,
          commissionAmount: true,
          balance: { select: { amount: true } },
        },
      }),
      this.prisma.store.count({ where }),
    ]);

    return paginated(
      items.map(({ balance, commissionAmount, ...s }) => ({
        ...s,
        status: s.status as StoreStatus,
        // `balance` relation ob'ektini javobga CHIQARMAYMIZ — faqat admin
        // uchun raqamni beramiz, aks holda maydon yo'q.
        ...(isAdminView ? { balance: Number(balance?.amount ?? 0) } : {}),
        ...commissionForAdmin(isAdminView, commissionAmount),
      })),
      { page: query.page, limit: query.limit, total },
    );
  }

  async getById(auth: AuthContext, id: string): Promise<StoreDetailDto> {
    const store = await this.prisma.store.findUnique({
      where: { id },
      select: {
        ...STORE_SELECT,
        commissionAmount: true,
        createdAt: true,
        neighborhood: { select: { name: true } },
      },
    });

    if (!store) throw AppError.notFound('Do\'kon topilmadi');

    this.assertVisible(auth, {
      neighborhoodId: store.neighborhoodId,
      status: store.status,
      isOpen: store.isOpen,
    });

    const role = auth.activeRole.role;

    return {
      id: store.id,
      name: store.name,
      category: store.category,
      status: store.status as StoreStatus,
      phoneNumber: store.phoneNumber,
      address: store.address,
      neighborhoodId: store.neighborhoodId,
      isOpen: store.isOpen,
      imageUrl: store.imageUrl,
      neighborhoodName: store.neighborhood.name,
      createdAt: store.createdAt.toISOString(),
      ...commissionForAdmin(
        role === RoleName.ADMIN || role === RoleName.SUPER_ADMIN,
        store.commissionAmount,
      ),
    };
  }

  /**
   * Do'kon shu foydalanuvchiga ko'rinadimi?
   *
   * Ro'yxat filtri IDOR'ni oldini oladi, lekin bitta yozuvni ID bo'yicha
   * so'rashda alohida tekshiruv kerak — aks holda mijoz boshqa mahalladagi
   * do'kon ID'sini taxmin qilib, uning ma'lumotini (jumladan telefon
   * raqamini) o'qib olishi mumkin edi.
   */
  private assertVisible(
    auth: AuthContext,
    store: { neighborhoodId: string; status: string; isOpen: boolean },
  ): void {
    const role = auth.activeRole.role;

    if (role === RoleName.ADMIN) return;

    if (role === RoleName.CUSTOMER) {
      const own = this.userService.requireCustomerNeighborhood(auth);
      // `isOpen` BU YERDA tekshirilmaydi — ro'yxatdagi kabi, yopiq
      // do'kon mijozga "topilmadi" emas, "yopiq" bo'lib ko'rinishi
      // kerak. Faqat mahalla va status (bloklanmaganmi) tekshiriladi.
      if (store.neighborhoodId !== own || store.status !== StoreStatus.ACTIVE) {
        // "Boshqa mahallada" demaymiz — bu do'kon MAVJUDLIGINI
        // tasdiqlab qo'yardi. 404 — resurs yo'qdek ko'rinadi.
        throw AppError.notFound('Do\'kon topilmadi');
      }
      return;
    }

    if (store.neighborhoodId !== auth.activeRole.neighborhoodId) {
      throw AppError.notFound('Do\'kon topilmadi');
    }
  }

  /**
   * Buyurtma yaratishda do'konni tekshiradi.
   * Orders servisi shuni chaqiradi — mantiq bitta joyda tursin.
   */
  async assertOrderable(
    neighborhoodId: string,
    storeId: string,
  ): Promise<{ id: string; name: string; neighborhoodId: string }> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true, name: true, status: true, isOpen: true, neighborhoodId: true },
    });

    if (!store) throw AppError.notFound('Do\'kon topilmadi');

    // Mahalla mosligi — mijoz boshqa mahalladagi do'konga buyurtma
    // bera olmaydi (biznes qoida #14).
    if (store.neighborhoodId !== neighborhoodId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Bu do\'kon sizning mahallangizda emas',
        `do'kon mahallasi=${store.neighborhoodId}, mijoz mahallasi=${neighborhoodId}`,
      );
    }

    if (store.status !== StoreStatus.ACTIVE) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.STORE_INACTIVE,
        message: 'Do\'kon hozir buyurtma qabul qilmayapti',
        internalDetail: `store=${storeId} admin tomonidan to'xtatilgan (status=${store.status})`,
      });
    }

    // Do'konchi ishni tugatgan — mijoz ro'yxatda ko'rmasligi kerak edi,
    // lekin eski cache yoki to'g'ridan-to'g'ri so'rov bo'lishi mumkin.
    if (!store.isOpen) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.STORE_INACTIVE,
        message: 'Do\'kon hozir yopiq',
        internalDetail: `store=${storeId} isOpen=false (do'konchi ishni tugatgan)`,
      });
    }

    return { id: store.id, name: store.name, neighborhoodId: store.neighborhoodId };
  }

  // ═══════════════════════════════════════════════════════════════════
  // ISH HOLATI — "Ishni boshlash" / "Ishni tugatish"
  // ═══════════════════════════════════════════════════════════════════

  /** Do'konchining o'z do'koni — dashboard uchun (balans va holat bilan). */
  async getMyStore(auth: AuthContext): Promise<
    StoreDetailDto & {
      isOpen: boolean;
      openedAt: string | null;
      activeOrderCount: number;
      pendingOrderCount: number;
    }
  > {
    const storeId = this.requireOwnStoreId(auth);

    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      select: {
        ...STORE_SELECT,
        isOpen: true,
        openedAt: true,
        createdAt: true,
        neighborhood: { select: { name: true } },
      },
    });

    const [activeOrderCount, pendingOrderCount] = await this.prisma.$transaction([
      this.prisma.order.count({
        where: { storeId, status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } },
      }),
      this.prisma.order.count({
        where: { storeId, status: OrderStatus.WAITING_FOR_STORE },
      }),
    ]);

    return {
      id: store.id,
      name: store.name,
      category: store.category,
      status: store.status as StoreStatus,
      phoneNumber: store.phoneNumber,
      address: store.address,
      neighborhoodId: store.neighborhoodId,
      neighborhoodName: store.neighborhood.name,
      createdAt: store.createdAt.toISOString(),
      isOpen: store.isOpen,
      imageUrl: store.imageUrl,
      openedAt: store.openedAt?.toISOString() ?? null,
      activeOrderCount,
      pendingOrderCount,
    };
  }

  /**
   * "Ishni boshlash".
   *
   * Ikki shart (talab bo'yicha):
   *   1. `Store.status === ACTIVE` — admin ruxsat bergan
   *   2. Balans yetarli — har buyurtmadan komissiya yechiladi, balans
   *      manfiyga tushmasligi uchun kirish darvozasida to'xtatamiz
   */
  async startWork(
    auth: AuthContext,
    checkBalance: (storeId: string) => Promise<{
      sufficient: boolean;
      amount: string;
      threshold: string;
    }>,
  ): Promise<{ isOpen: boolean; openedAt: string }> {
    const storeId = this.requireOwnStoreId(auth);

    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: storeId },
      select: { status: true, isOpen: true },
    });

    // Shart 1: admin ruxsati. Do'konchi buni chetlab o'ta olmaydi —
    // aks holda bloklash ma'nosiz bo'lardi.
    if (store.status !== StoreStatus.ACTIVE) {
      throw new AppError({
        statusCode: 403,
        code: ErrorCode.STORE_INACTIVE,
        message:
          'Do\'koningiz vaqtincha to\'xtatilgan. Mahalla boshqaruvchisiga murojaat qiling.',
        internalDetail: `store=${storeId} status=${store.status}`,
      });
    }

    // Shart 2: balans.
    const balance = await checkBalance(storeId);

    if (!balance.sufficient) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INSUFFICIENT_BALANCE,
        message: `Balansingizda pul yo'q (${balance.amount} / ${balance.threshold} so'm). Balansni to'ldirish uchun mahalla administratoriga murojaat qiling.`,
        internalDetail: `store=${storeId} balans=${balance.amount} chegara=${balance.threshold}`,
      });
    }

    const openedAt = new Date();

    // Allaqachon ochiq bo'lsa ham xato bermaymiz — idempotent.
    // Client ikki marta bossa yoki tarmoq qayta yuborsa, natija bir xil.
    await this.prisma.store.update({
      where: { id: storeId },
      data: { isOpen: true, openedAt: store.isOpen ? undefined : openedAt },
    });

    return { isOpen: true, openedAt: openedAt.toISOString() };
  }

  /**
   * "Ishni tugatish".
   *
   * Faol buyurtma bo'lsa yopib bo'lmaydi — mijoz kutib qolgan,
   * kuryer yo'lda bo'lishi mumkin.
   */
  async endWork(auth: AuthContext): Promise<{ isOpen: boolean }> {
    const storeId = this.requireOwnStoreId(auth);

    const activeCount = await this.prisma.order.count({
      where: { storeId, status: { in: ACTIVE_ORDER_STATUSES as OrderStatus[] } },
    });

    if (activeCount > 0) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.CONFLICT,
        message: `Sizda ${activeCount} ta tugallanmagan buyurtma bor. Avval ularni yakunlang.`,
        internalDetail: `store=${storeId} activeOrders=${activeCount}`,
      });
    }

    await this.prisma.store.update({
      where: { id: storeId },
      data: { isOpen: false, openedAt: null },
    });

    return { isOpen: false };
  }

  private requireOwnStoreId(auth: AuthContext): string {
    if (auth.activeRole.role !== RoleName.STORE_OWNER) {
      throw AppError.forbidden(
        ErrorCode.FORBIDDEN,
        'Bu amal do\'kon egasi uchun',
        `user=${auth.userId} rol=${auth.activeRole.role}`,
      );
    }

    const storeId = auth.activeRole.storeId;
    if (!storeId) {
      throw AppError.forbidden(
        ErrorCode.OUT_OF_SCOPE,
        'Rolingiz do\'konga bog\'lanmagan',
        `user=${auth.userId} STORE_OWNER roli storeId'siz`,
      );
    }

    return storeId;
  }

  async create(
    auth: AuthContext,
    input: {
      name: string;
      category?: string;
      address?: string;
      phoneNumber?: string;
      neighborhoodId: string;
      /** `null` — mahalla tarifi ishlaydi (alohida kelishuv yo'q). */
      commissionAmount?: string | null;
    },
  ): Promise<StoreDetailDto> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (input.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizda do\'kon qo\'shishingiz mumkin');
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const store = await tx.store.create({
        data: {
          neighborhoodId: input.neighborhoodId,
          name: input.name,
          category: input.category ?? null,
          address: input.address ?? null,
          phoneNumber: input.phoneNumber ?? null,
          commissionAmount: input.commissionAmount ?? null,
          status: StoreStatus.INACTIVE,
          createdByAdminId: auth.userId,
        },
      });

      await tx.balance.create({
        data: {
          storeId: store.id,
          amount: new Prisma.Decimal(0),
          currency: 'UZS',
        },
      });

      return store;
    });

    return toWrittenStoreDto(created);
  }

  /**
   * Do'konni tahrirlaydi.
   *
   * `commissionAmount` PUT semantikasiga bo'ysunadi (`name`/`address`
   * kabi): berilmasa — `null`, ya'ni alohida tarif OLIB TASHLANADI va
   * do'kon mahalla tarifiga qaytadi. Admin panel maydonni bo'sh
   * yuborganda aynan shu kerak.
   */
  async update(
    auth: AuthContext,
    id: string,
    input: {
      name: string;
      category?: string;
      address?: string;
      phoneNumber?: string;
      commissionAmount?: string | null;
    },
  ): Promise<StoreDetailDto> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw AppError.notFound('Do\'kon topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (store.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi do\'konni tahrirlashingiz mumkin');
      }
    }

    const updated = await this.prisma.store.update({
      where: { id },
      data: {
        name: input.name,
        category: input.category ?? null,
        address: input.address ?? null,
        phoneNumber: input.phoneNumber ?? null,
        commissionAmount: input.commissionAmount ?? null,
      },
    });

    return toWrittenStoreDto(updated);
  }

  /**
   * Do'kon rasmini yuklaydi/almashtiradi.
   *
   * Validatsiya (format, 1 MB) `StoreImageService` ichida — bu yerda
   * faqat kim va qaysi do'konga yuklashi mumkinligi tekshiriladi,
   * `update()` bilan bir xil qamrov qoidasi.
   */
  async updateImage(
    auth: AuthContext,
    id: string,
    file: { buffer: Buffer; mimetype: string },
  ): Promise<StoreDetailDto> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw AppError.notFound('Do\'kon topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (store.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi do\'konni tahrirlashingiz mumkin');
      }
    }

    const imageUrl = await this.storeImageService.save({
      buffer: file.buffer,
      mimetype: file.mimetype,
      previousImageUrl: store.imageUrl,
    });

    const updated = await this.prisma.store.update({
      where: { id },
      data: { imageUrl },
    });

    return toWrittenStoreDto(updated);
  }

  /**
   * Do'konni butunlay o'chiradi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  TARIX bo'lsa O'CHIRMAYMIZ
   *
   *  Buyurtma (`Order.storeId` Restrict) yoki balans harakati
   *  (`BalanceTransaction` Restrict) bo'lsa, DB o'zi rad etadi va
   *  foydalanuvchi tushunarsiz 500 ko'rardi. Shuning uchun oldindan
   *  tekshirib, aniq xabar bilan bloklashni taklif qilamiz — moliyaviy
   *  yozuvlar hech qachon jimgina yo'qolmasin.
   *
   *  Faqat TOZA do'kon (buyurtmasiz, tranzaksiyasiz) o'chadi: uning
   *  bo'sh balansi va do'koni bitta tranzaksiyada olib tashlanadi.
   *  InviteCode'lar Cascade, `UserRole.storeId` esa SetNull bilan
   *  o'zi ergashadi.
   * ══════════════════════════════════════════════════════════════════
   */
  /**
   * Do'konni o'chiradi.
   *
   * Qoidalar:
   *  1. Buyurtma bo'lsa — hech qachon o'chirilmaydi (tarix).
   *  2. Balans > 0 bo'lsa — o'chirilmaydi (pul bor).
   *  3. Balans = 0, tranzaksiya tarixi bor, `force = false` —
   *     409 qaytaradi (frontend ogohlantirishni ko'rsatadi).
   *  4. Balans = 0, `force = true` — tranzaksiyalar bilan birga
   *     o'chiriladi (admin ogohlantirishni tasdiqlagan).
   */
  async remove(auth: AuthContext, id: string, force = false): Promise<{ id: string }> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const store = await this.prisma.store.findUnique({
      where: { id },
      select: {
        id: true,
        neighborhoodId: true,
        imageUrl: true,
        balance: { select: { id: true, amount: true } },
      },
    });
    if (!store) throw AppError.notFound('Do\'kon topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (store.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi do\'konni o\'chirishingiz mumkin');
      }
    }

    // Buyurtma bo'lsa — har doim bloklanadi.
    const orderCount = await this.prisma.order.count({ where: { storeId: id } });
    if (orderCount > 0) {
      throw AppError.conflict(
        'Bu do\'konda buyurtmalar bor — o\'chirib bo\'lmaydi. Buning o\'rniga bloklang.',
      );
    }

    if (store.balance) {
      // Balans musbat bo'lsa o'chirib bo'lmaydi — pul yo'qoladi.
      const amount = new Prisma.Decimal(store.balance.amount);
      if (amount.greaterThan(0)) {
        throw AppError.conflict(
          `Bu do'konning balansi ${amount.toString()} so'm — avval balansni nolga tushiring.`,
        );
      }

      const txCount = await this.prisma.balanceTransaction.count({
        where: { balanceId: store.balance.id },
      });

      // Balans 0, lekin tranzaksiya tarixi bor va admin hali
      // tasdiqlagan emas — ogohlantirishga qaytamiz.
      if (txCount > 0 && !force) {
        throw AppError.conflict(
          'Bu do\'konda balans harakatlari bor — o\'chirib bo\'lmaydi. Buning o\'rniga bloklang.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (store.balance) {
        // `force=true` da avval tranzaksiyalarni o'chiramiz,
        // keyin balansni, oxirida do'konni.
        await tx.balanceTransaction.deleteMany({ where: { balanceId: store.balance.id } });
        await tx.balance.delete({ where: { id: store.balance.id } });
      }
      await tx.store.delete({ where: { id } });
    });

    // DB tranzaksiyasi tugagandan keyin — agar disk operatsiyasi
    // muvaffaqiyatsiz bo'lsa ham, do'kon o'chirilgani rollback
    // bo'lmasligi kerak (yetim fayl diskda qolishi jiddiy emas).
    await this.storeImageService.remove(store.imageUrl);

    return { id };
  }

  async updateStatus(
    auth: AuthContext,
    id: string,
    status: StoreStatus,
  ): Promise<StoreDetailDto> {
    if (auth.activeRole.role !== RoleName.SUPER_ADMIN && auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amalni bajarish ruxsati yo\'q');
    }

    const store = await this.prisma.store.findUnique({ where: { id } });
    if (!store) throw AppError.notFound('Do\'kon topilmadi');

    if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
      if (store.neighborhoodId !== auth.activeRole.neighborhoodId) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi do\'konni tahrirlashingiz mumkin');
      }
    }

    const updated = await this.prisma.store.update({
      where: { id },
      data: { status },
    });

    return toWrittenStoreDto(updated);
  }
}
