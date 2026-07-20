import type { Prisma, PrismaClient } from '@prisma/client';
import { InviteCodeStatus, type InviteCodeType } from '@qorgon/types';

/**
 * `include` bloki — barcha o'qish metodlarida bir xil, shuning uchun
 * bir joyda e'lon qilinadi. Bu DTO mapper'ining kutgan shakli bilan
 * repozitoriy qaytargan shakl har doim mos bo'lishini kafolatlaydi.
 */
export const INVITE_CODE_INCLUDE = {
  store: {
    select: {
      id: true,
      name: true,
      neighborhoodId: true,
      neighborhood: { select: { name: true } },
    },
  },
  courier: {
    select: {
      id: true,
      fullName: true,
      neighborhoodId: true,
      neighborhood: { select: { name: true } },
    },
  },
  usedBy: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.InviteCodeInclude;

export type InviteCodeWithRelations = Prisma.InviteCodeGetPayload<{
  include: typeof INVITE_CODE_INCLUDE;
}>;

export interface ListFilters {
  neighborhoodId?: string;
  type?: InviteCodeType;
  status?: InviteCodeStatus;
  storeId?: string;
  courierId?: string;
}

export class InviteCodeRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<InviteCodeWithRelations | null> {
    return this.prisma.inviteCode.findUnique({
      where: { id },
      include: INVITE_CODE_INCLUDE,
    });
  }

  async findByCode(code: string): Promise<InviteCodeWithRelations | null> {
    return this.prisma.inviteCode.findUnique({
      where: { code },
      include: INVITE_CODE_INCLUDE,
    });
  }

  async existsByCode(code: string): Promise<boolean> {
    const found = await this.prisma.inviteCode.findUnique({
      where: { code },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * Mahalla bo'yicha filtr `InviteCode`da to'g'ridan-to'g'ri maydon emas —
   * u bog'langan Store yoki Courier orqali aniqlanadi. Shuning uchun
   * `OR` bilan ikkala yo'l ham qamrab olinadi.
   */
  private buildWhere(filters: ListFilters): Prisma.InviteCodeWhereInput {
    const where: Prisma.InviteCodeWhereInput = {};

    if (filters.type) where.type = filters.type;
    if (filters.status) where.status = filters.status;
    if (filters.storeId) where.storeId = filters.storeId;
    if (filters.courierId) where.courierId = filters.courierId;

    if (filters.neighborhoodId) {
      where.OR = [
        { store: { neighborhoodId: filters.neighborhoodId } },
        { courier: { neighborhoodId: filters.neighborhoodId } },
      ];
    }

    return where;
  }

  async list(params: {
    filters: ListFilters;
    skip: number;
    take: number;
    orderBy: Array<Record<string, 'asc' | 'desc'>>;
  }): Promise<{ items: InviteCodeWithRelations[]; total: number }> {
    const where = this.buildWhere(params.filters);

    // `$transaction` bilan — count va list bir xil snapshot'dan o'qilsin.
    // Aks holda ikki so'rov orasida yangi qator qo'shilsa, `total` va
    // sahifadagi ma'lumot bir-biriga mos kelmay qoladi.
    const [items, total] = await this.prisma.$transaction([
      this.prisma.inviteCode.findMany({
        where,
        include: INVITE_CODE_INCLUDE,
        skip: params.skip,
        take: params.take,
        orderBy: params.orderBy,
      }),
      this.prisma.inviteCode.count({ where }),
    ]);

    return { items, total };
  }

  async create(data: {
    code: string;
    type: InviteCodeType;
    storeId: string | null;
    courierId: string | null;
    createdByAdminId: string;
    expiresAt: Date | null;
  }): Promise<InviteCodeWithRelations> {
    return this.prisma.inviteCode.create({
      data: {
        code: data.code,
        type: data.type,
        status: InviteCodeStatus.PENDING,
        storeId: data.storeId,
        courierId: data.courierId,
        createdByAdminId: data.createdByAdminId,
        expiresAt: data.expiresAt,
      },
      include: INVITE_CODE_INCLUDE,
    });
  }

  /**
   * Statusni ATOMIK almashtirish (compare-and-swap).
   *
   * `updateMany` + `where: { status: expectedStatus }` — bu Postgres'da
   * bitta `UPDATE ... WHERE` so'roviga aylanadi. Ikki parallel so'rov
   * kelganda birinchisi qatorni qulflaydi, ikkinchisi kutadi va qulf
   * bo'shagach shartni QAYTA tekshiradi — status endi PENDING emas,
   * shuning uchun `count: 0` qaytadi.
   *
   * Aynan shu — biznes qoida #9 ("bir martalik") ning texnik kafolati.
   * `findFirst` + `update` ketma-ketligi bu kafolatni BERMAYDI.
   *
   * @returns o'zgartirilgan qatorlar soni — 1 bo'lsa muvaffaqiyat, 0 bo'lsa
   *          boshqa so'rov ulgurgan
   */
  async compareAndSetStatus(
    params: {
      id: string;
      expectedStatus: InviteCodeStatus;
      newStatus: InviteCodeStatus;
      usedByUserId?: string;
      usedAt?: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client = tx ?? this.prisma;

    const result = await client.inviteCode.updateMany({
      where: { id: params.id, status: params.expectedStatus },
      data: {
        status: params.newStatus,
        ...(params.usedByUserId ? { usedByUserId: params.usedByUserId } : {}),
        ...(params.usedAt ? { usedAt: params.usedAt } : {}),
      },
    });

    return result.count;
  }
}
