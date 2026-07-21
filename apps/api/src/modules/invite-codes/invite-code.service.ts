import { Prisma, type PrismaClient } from '@prisma/client';
import {
  InviteCodeStatus,
  InviteCodeType,
  RoleName,
  UserRoleStatus,
  type AuthContext,
  type CreatedInviteCodeDto,
  type InviteCodeDto,
  type PaginatedResult,
  type RedeemedInviteDto,
} from '@qorgon/types';
import type {
  CreateInviteCodeInput,
  ListInviteCodesQuery,
} from '@qorgon/shared';
import { INVITE_CODE_SORT_FIELDS } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { assertNeighborhoodScope, buildNeighborhoodFilter } from '../../shared/guards/scope.guard';
import { paginated, parseSort, toPrismaPagination } from '../../shared/utils/pagination';
import { AuditAction, AuditService } from '../../shared/services/audit.service';
import { IdentityService } from '../auth/identity.service';
import { generateInviteCode } from './code-generator';
import {
  INVITE_CODE_INCLUDE,
  InviteCodeRepository,
  type InviteCodeWithRelations,
} from './invite-code.repository';

/** Kod to'qnashuvi bo'lganda necha marta qayta urinish. */
const CODE_GENERATION_MAX_ATTEMPTS = 5;

export interface InviteCodeServiceConfig {
  /** Deep-link qurish uchun: `https://t.me/<bot>/<app>?startapp=<code>` */
  botUsername: string;
  miniAppShortName: string;
}

export class InviteCodeService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly repository: InviteCodeRepository,
    private readonly identityService: IdentityService,
    private readonly auditService: AuditService,
    private readonly config: InviteCodeServiceConfig,
  ) {}

  // ═══════════════════════════════════════════════════════════════════
  // YARATISH
  // ═══════════════════════════════════════════════════════════════════

  async create(
    auth: AuthContext,
    input: CreateInviteCodeInput,
  ): Promise<CreatedInviteCodeDto> {
    // 1. Maqsad (Store yoki Courier) mavjudligini va qamrovga
    //    tushishini tekshiramiz.
    const target = await this.loadAndAuthorizeTarget(auth, input);

    // 2. Maqsad allaqachon egallanganmi?
    //    Bu tekshiruvsiz admin ikkinchi kod yaratib yuborishi mumkin,
    //    va uni faollashtirishga urinish faqat redeem bosqichida
    //    xato berardi — ya'ni kod behuda tarqatilgan bo'lardi.
    await this.assertTargetUnclaimed(input, target);

    // 3. Kod generatsiyasi + to'qnashuvda qayta urinish.
    const code = await this.generateUniqueCode();

    const created = await this.prisma.$transaction(async (tx) => {
      const inviteCode = await tx.inviteCode.create({
        data: {
          code,
          type: input.type,
          status: InviteCodeStatus.PENDING,
          storeId: input.storeId ?? null,
          courierId: input.courierId ?? null,
          createdByAdminId: auth.userId,
          expiresAt: input.expiresAt ?? null,
        },
        include: INVITE_CODE_INCLUDE,
      });

      await this.auditService.write(
        this.auditService.fromAuth(auth, {
          action: AuditAction.INVITE_CODE_CREATED,
          entityType: 'InviteCode',
          entityId: inviteCode.id,
          neighborhoodId: target.neighborhoodId,
          metadata: {
            type: input.type,
            storeId: input.storeId ?? null,
            courierId: input.courierId ?? null,
            expiresAt: input.expiresAt?.toISOString() ?? null,
            // Kodning O'ZI audit log'ga YOZILMAYDI — u sir, va audit log
            // SUPER_ADMIN'lar tomonidan o'qiladi.
          },
        }),
        tx,
      );

      return inviteCode;
    });

    return {
      ...this.toDto(created),
      deepLink: this.buildDeepLink(code),
    };
  }

  private async generateUniqueCode(): Promise<string> {
    for (let attempt = 0; attempt < CODE_GENERATION_MAX_ATTEMPTS; attempt += 1) {
      const code = generateInviteCode();
      if (!(await this.repository.existsByCode(code))) {
        return code;
      }
    }

    // 30^8 kombinatsiyada 5 marta ketma-ket to'qnashuv — statistik jihatdan
    // deyarli imkonsiz. Bu sodir bo'lsa, generator buzilgan (masalan
    // entropiya manbai ishlamayapti). Jimgina davom etish o'rniga
    // ochiq xato beramiz.
    throw new AppError({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Kod yaratib bo\'lmadi, qayta urinib ko\'ring',
      internalDetail: `${CODE_GENERATION_MAX_ATTEMPTS} marta kod to'qnashuvi — generator tekshirilsin`,
    });
  }

  /** Store/Courier'ni yuklaydi va SUPER_ADMIN qamrovini tekshiradi. */
  private async loadAndAuthorizeTarget(
    auth: AuthContext,
    input: CreateInviteCodeInput,
  ): Promise<{ neighborhoodId: string; neighborhoodName: string }> {
    if (input.type === InviteCodeType.STORE_OWNER) {
      const store = await this.prisma.store.findUnique({
        where: { id: input.storeId },
        select: {
          id: true,
          neighborhoodId: true,
          neighborhood: { select: { name: true } },
        },
      });

      if (!store) throw AppError.notFound('Do\'kon topilmadi');

      // SUPER_ADMIN boshqa mahalladagi do'konga kod yarata olmaydi.
      assertNeighborhoodScope(auth, store.neighborhoodId);

      return {
        neighborhoodId: store.neighborhoodId,
        neighborhoodName: store.neighborhood.name,
      };
    }

    const courier = await this.prisma.courier.findUnique({
      where: { id: input.courierId },
      select: {
        id: true,
        neighborhoodId: true,
        neighborhood: { select: { name: true } },
      },
    });

    if (!courier) throw AppError.notFound('Kuryer topilmadi');

    assertNeighborhoodScope(auth, courier.neighborhoodId);

    return {
      neighborhoodId: courier.neighborhoodId,
      neighborhoodName: courier.neighborhood.name,
    };
  }

  private async assertTargetUnclaimed(
    input: CreateInviteCodeInput,
    _target: { neighborhoodId: string },
  ): Promise<void> {
    if (input.type === InviteCodeType.STORE_OWNER) {
      const owner = await this.prisma.userRole.findUnique({
        where: { storeId: input.storeId },
        select: { id: true },
      });

      if (owner) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.STORE_ALREADY_CLAIMED,
          message: 'Bu do\'konning egasi allaqachon biriktirilgan',
        });
      }
      return;
    }

    const claimed = await this.prisma.userRole.findUnique({
      where: { courierId: input.courierId },
      select: { id: true },
    });

    if (claimed) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.COURIER_ALREADY_CLAIMED,
        message: 'Bu kuryer profili allaqachon biriktirilgan',
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // FAOLLASHTIRISH (redeem) — modulning eng kritik qismi
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Kodni faollashtirib, foydalanuvchiga yangi rol biriktiradi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  PARALLELLIK MODELI
   *
   *  Ikki foydalanuvchi bir xil kodni bir vaqtda yuborsa nima bo'ladi?
   *
   *  Butun amal BITTA tranzaksiya ichida, va statusni o'zgartirish
   *  compare-and-swap orqali (`WHERE status = 'PENDING'`) bajariladi:
   *
   *    T1: BEGIN → UPDATE ... WHERE status='PENDING' → count=1 → davom
   *    T2: BEGIN → UPDATE ... WHERE status='PENDING' → T1 qulfida KUTADI
   *    T1: UserRole yaratadi → COMMIT
   *    T2: qulf bo'shadi → shartni QAYTA baholaydi → status endi 'USED'
   *        → count=0 → xato → ROLLBACK
   *
   *  Natija: rol AYNAN BITTA marta beriladi (biznes qoida #9).
   *
   *  `findFirst` + keyin `update` ketma-ketligi bu kafolatni BERMAYDI —
   *  ikkala tranzaksiya ham "PENDING" ko'rib, ikkalasi ham rol yaratardi.
   * ══════════════════════════════════════════════════════════════════
   */
  async redeem(auth: AuthContext, code: string): Promise<RedeemedInviteDto> {
    const result = await this.prisma.$transaction(async (tx) => {
      const inviteCode = await tx.inviteCode.findUnique({
        where: { code },
        include: INVITE_CODE_INCLUDE,
      });

      // Mavjud emas — "topilmadi" emas, "yaroqsiz" deymiz. Farqlansa,
      // hujumchi qaysi kodlar mavjudligini aniqlab olishi mumkin edi.
      if (!inviteCode) {
        throw new AppError({
          statusCode: 400,
          code: ErrorCode.INVITE_CODE_INVALID,
          message: 'Kod yaroqsiz',
          internalDetail: `code=${code} topilmadi (user=${auth.userId})`,
        });
      }

      this.assertCodeUsable(inviteCode);

      const target = this.resolveTarget(inviteCode);

      const roleRecord = await tx.role.findUniqueOrThrow({
        where: { name: target.roleName },
        select: { id: true },
      });

      // Bitta userda bitta rol: kod yangi rol QO'SHMAYDI, mavjud
      // CUSTOMER rolini ALMASHTIRADI. Shuning uchun tekshiruv "shu rol
      // allaqachon bormi" emas, "hozirgi roli almashtirsa bo'ladiganmi".
      const current = await tx.userRole.findUnique({
        where: { userId: auth.userId },
        select: { id: true, role: { select: { name: true } } },
      });

      if (!current) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.ROLE_NOT_ASSIGNED,
          message: 'Hisobingizda rol yo\'q. Administrator bilan bog\'laning.',
          internalDetail: `user=${auth.userId} da UserRole yo'q — kod ishlatib bo'lmaydi`,
        });
      }

      if (current.role.name === target.roleName) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.ROLE_ALREADY_ASSIGNED,
          message: 'Sizda bunday rol allaqachon mavjud',
          internalDetail: `user=${auth.userId} rol=${target.roleName}`,
        });
      }

      // ADMIN yoki SUPER_ADMIN'ni kod orqali pastga tushirib bo'lmaydi —
      // aks holda kimdir adminga kod berib, uni huquqidan mahrum qilardi.
      if (current.role.name !== RoleName.CUSTOMER) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.ROLE_ALREADY_ASSIGNED,
          message:
            'Sizda boshqa rol biriktirilgan. Avval administrator uni bekor qilishi kerak.',
          internalDetail: `user=${auth.userId} joriy rol=${current.role.name}, kod rol=${target.roleName}`,
        });
      }

      // ── ATOMIK BOSQICH ──────────────────────────────────────────
      // Statusni PENDING → USED ga o'tkazamiz. `count === 0` bo'lsa,
      // boshqa tranzaksiya ulgurgan.
      const updatedCount = await tx.inviteCode.updateMany({
        where: { id: inviteCode.id, status: InviteCodeStatus.PENDING },
        data: {
          status: InviteCodeStatus.USED,
          usedByUserId: auth.userId,
          usedAt: new Date(),
        },
      });

      if (updatedCount.count === 0) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.INVITE_CODE_ALREADY_USED,
          message: 'Bu kod allaqachon ishlatilgan',
          internalDetail:
            `code=${code} uchun parallel redeem — bu tranzaksiya yutqazdi (user=${auth.userId})`,
        });
      }

      // ── Rol biriktirish ─────────────────────────────────────────
      let userRole;
      try {
        // Yangi qator EMAS — mavjud CUSTOMER rolini o'rniga yozamiz.
        userRole = await tx.userRole.update({
          where: { id: current.id },
          data: {
            roleId: roleRecord.id,
            // Mahalla MAQSADDAN olinadi, client'dan emas — biznes
            // qoida #12/#13 (do'kon/kuryer bitta mahallaga tegishli).
            neighborhoodId: target.neighborhoodId,
            storeId: target.storeId,
            courierId: target.courierId,
            status: UserRoleStatus.ACTIVE,
          },
          select: { id: true },
        });
      } catch (error) {
        // `storeId`/`courierId` unique constraint — maqsad shu oraliqda
        // boshqa kod orqali egallangan.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new AppError({
            statusCode: 409,
            code:
              inviteCode.type === InviteCodeType.STORE_OWNER
                ? ErrorCode.STORE_ALREADY_CLAIMED
                : ErrorCode.COURIER_ALREADY_CLAIMED,
            message: 'Bu profil allaqachon boshqa foydalanuvchiga biriktirilgan',
            internalDetail: `P2002: ${JSON.stringify(error.meta)}`,
          });
        }
        throw error;
      }

      await this.auditService.write(
        {
          actorUserId: auth.userId,
          action: AuditAction.INVITE_CODE_REDEEMED,
          entityType: 'InviteCode',
          entityId: inviteCode.id,
          neighborhoodId: target.neighborhoodId,
          metadata: {
            type: inviteCode.type,
            grantedRole: target.roleName,
            userRoleId: userRole.id,
            storeId: target.storeId,
            courierId: target.courierId,
          },
        },
        tx,
      );

      return {
        userRoleId: userRole.id,
        role: target.roleName,
        neighborhoodId: target.neighborhoodId,
        neighborhoodName: target.neighborhoodName,
        storeId: target.storeId,
        storeName: target.storeName,
        courierId: target.courierId,
        courierName: target.courierName,
      };
    });

    // Cache invalidatsiyasi TRANZAKSIYADAN KEYIN — agar tranzaksiya
    // rollback bo'lsa, cache'ni behuda tozalagan bo'lardik.
    // Busiz foydalanuvchi yangi rolini TTL tugaguncha (5 daq) ko'rmaydi.
    await this.identityService.invalidate(auth.userId);

    return result;
  }

  /** Kod ishlatishga yaroqlimi — status va muddat tekshiruvi. */
  private assertCodeUsable(inviteCode: {
    status: string;
    expiresAt: Date | null;
    code: string;
  }): void {
    if (inviteCode.status === InviteCodeStatus.USED) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVITE_CODE_ALREADY_USED,
        message: 'Bu kod allaqachon ishlatilgan',
      });
    }

    if (inviteCode.status === InviteCodeStatus.REVOKED) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVITE_CODE_REVOKED,
        message: 'Bu kod bekor qilingan',
      });
    }

    if (inviteCode.status === InviteCodeStatus.EXPIRED) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVITE_CODE_EXPIRED,
        message: 'Bu kod muddati tugagan',
      });
    }

    // Muddat tekshiruvi statusdan ALOHIDA: fon vazifasi kodni hali
    // EXPIRED ga o'tkazmagan bo'lishi mumkin, lekin u allaqachon
    // yaroqsiz. Ya'ni haqiqat manbai — `expiresAt`, `status` emas.
    if (inviteCode.expiresAt && inviteCode.expiresAt.getTime() <= Date.now()) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVITE_CODE_EXPIRED,
        message: 'Bu kod muddati tugagan',
        internalDetail: `expiresAt=${inviteCode.expiresAt.toISOString()} (status hali ${inviteCode.status})`,
      });
    }
  }

  /** Kod turidan qaysi rol/mahalla/maqsad kelib chiqishini aniqlaydi. */
  private resolveTarget(inviteCode: InviteCodeWithRelations): {
    roleName: RoleName;
    neighborhoodId: string;
    neighborhoodName: string;
    storeId: string | null;
    storeName: string | null;
    courierId: string | null;
    courierName: string | null;
  } {
    if (inviteCode.type === InviteCodeType.STORE_OWNER) {
      const store = inviteCode.store;
      if (!store) {
        // DB CHECK constraint buni oldini oladi; bu yerga yetib kelish
        // ma'lumotlar buzilganini bildiradi.
        throw new AppError({
          statusCode: 500,
          code: ErrorCode.INTERNAL_ERROR,
          message: 'Kod ma\'lumotlari buzilgan',
          internalDetail: 'type=STORE_OWNER, lekin store bo\'sh',
        });
      }
      return {
        roleName: RoleName.STORE_OWNER,
        neighborhoodId: store.neighborhoodId,
        neighborhoodName: store.neighborhood.name,
        storeId: store.id,
        storeName: store.name,
        courierId: null,
        courierName: null,
      };
    }

    const courier = inviteCode.courier;
    if (!courier) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Kod ma\'lumotlari buzilgan',
        internalDetail: 'type=COURIER, lekin courier bo\'sh',
      });
    }
    return {
      roleName: RoleName.COURIER,
      neighborhoodId: courier.neighborhoodId,
      neighborhoodName: courier.neighborhood.name,
      storeId: null,
      storeName: null,
      courierId: courier.id,
      courierName: courier.fullName,
    };
  }

  // ═══════════════════════════════════════════════════════════════════
  // O'QISH
  // ═══════════════════════════════════════════════════════════════════

  async list(
    auth: AuthContext,
    query: ListInviteCodesQuery,
  ): Promise<PaginatedResult<InviteCodeDto>> {
    // Mahalla filtri guard'dan keladi: SUPER_ADMIN uchun har doim
    // o'z mahallasi, ADMIN uchun — client so'ragani (yoki hammasi).
    const scope = buildNeighborhoodFilter(auth);
    const neighborhoodId =
      'neighborhoodId' in scope ? scope.neighborhoodId : query.neighborhoodId;

    const { skip, take } = toPrismaPagination(query);
    const orderBy = parseSort(query.sort, INVITE_CODE_SORT_FIELDS, {
      field: 'createdAt',
      direction: 'desc',
    });

    const { items, total } = await this.repository.list({
      filters: {
        ...(neighborhoodId ? { neighborhoodId } : {}),
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.storeId ? { storeId: query.storeId } : {}),
        ...(query.courierId ? { courierId: query.courierId } : {}),
      },
      skip,
      take,
      orderBy,
    });

    return paginated(
      items.map((item) => this.toDto(item)),
      { page: query.page, limit: query.limit, total },
    );
  }

  async getById(auth: AuthContext, id: string): Promise<InviteCodeDto> {
    const inviteCode = await this.repository.findById(id);
    if (!inviteCode) throw AppError.notFound('Kod topilmadi');

    const neighborhoodId =
      inviteCode.store?.neighborhoodId ?? inviteCode.courier?.neighborhoodId ?? null;

    assertNeighborhoodScope(auth, neighborhoodId);

    return this.toDto(inviteCode);
  }

  // ═══════════════════════════════════════════════════════════════════
  // BEKOR QILISH
  // ═══════════════════════════════════════════════════════════════════

  async revoke(auth: AuthContext, id: string, reason?: string): Promise<InviteCodeDto> {
    const inviteCode = await this.repository.findById(id);
    if (!inviteCode) throw AppError.notFound('Kod topilmadi');

    const neighborhoodId =
      inviteCode.store?.neighborhoodId ?? inviteCode.courier?.neighborhoodId ?? null;
    assertNeighborhoodScope(auth, neighborhoodId);

    // Ishlatilgan kodni bekor qilib bo'lmaydi — u allaqachon rol bergan.
    // Rolni olib tashlash butunlay boshqa amal (`DELETE /user-roles/:id`).
    if (inviteCode.status === InviteCodeStatus.USED) {
      throw new AppError({
        statusCode: 409,
        code: ErrorCode.INVITE_CODE_ALREADY_USED,
        message:
          'Ishlatilgan kodni bekor qilib bo\'lmaydi. Rolni olib tashlash uchun foydalanuvchi rollarini boshqaring.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      const count = await this.repository.compareAndSetStatus(
        {
          id,
          expectedStatus: inviteCode.status as InviteCodeStatus,
          newStatus: InviteCodeStatus.REVOKED,
        },
        tx,
      );

      if (count === 0) {
        throw new AppError({
          statusCode: 409,
          code: ErrorCode.CONFLICT,
          message: 'Kod holati o\'zgargan, sahifani yangilang',
          internalDetail: `compare-and-swap yutqazdi: id=${id}`,
        });
      }

      await this.auditService.write(
        this.auditService.fromAuth(auth, {
          action: AuditAction.INVITE_CODE_REVOKED,
          entityType: 'InviteCode',
          entityId: id,
          neighborhoodId,
          metadata: { reason: reason ?? null, previousStatus: inviteCode.status },
        }),
        tx,
      );
    });

    const updated = await this.repository.findById(id);
    return this.toDto(updated!);
  }

  // ═══════════════════════════════════════════════════════════════════
  // Yordamchilar
  // ═══════════════════════════════════════════════════════════════════

  private buildDeepLink(code: string): string {
    return `https://t.me/${this.config.botUsername}/${this.config.miniAppShortName}?startapp=${code}`;
  }

  private toDto(inviteCode: InviteCodeWithRelations): InviteCodeDto {
    const usedBy = inviteCode.usedBy;
    const target = inviteCode.store ?? inviteCode.courier;

    return {
      id: inviteCode.id,
      code: inviteCode.code,
      type: inviteCode.type as InviteCodeType,
      status: inviteCode.status as InviteCodeStatus,
      storeId: inviteCode.store?.id ?? null,
      storeName: inviteCode.store?.name ?? null,
      courierId: inviteCode.courier?.id ?? null,
      courierName: inviteCode.courier?.fullName ?? null,
      // XOR constraint tufayli target har doim mavjud; `??` faqat
      // tiplar uchun (Prisma ikkalasini ham nullable deb biladi).
      neighborhoodId: target?.neighborhoodId ?? '',
      neighborhoodName: target?.neighborhood.name ?? '',
      expiresAt: inviteCode.expiresAt?.toISOString() ?? null,
      usedAt: inviteCode.usedAt?.toISOString() ?? null,
      usedByUserId: usedBy?.id ?? null,
      usedByName: usedBy ? [usedBy.firstName, usedBy.lastName].filter(Boolean).join(' ') : null,
      createdByAdminId: inviteCode.createdByAdminId,
      createdAt: inviteCode.createdAt.toISOString(),
    };
  }
}
