import type { PrismaClient, Prisma } from '@prisma/client';
import type { NeighborhoodDto, PaginatedResult } from '@qorgon/types';
import type { ListNeighborhoodsQuery } from '@qorgon/shared';
import { NEIGHBORHOOD_SORT_FIELDS } from '@qorgon/shared';
import { AppError } from '../../shared/errors/app-error';
import { paginated, parseSort, toPrismaPagination } from '../../shared/utils/pagination';

export class NeighborhoodService {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Mahallalar ro'yxati.
   *
   * Qamrov cheklovi YO'Q — bu ataylab. Mahalla ro'yxati onboarding'da
   * kerak, ya'ni foydalanuvchi hali hech qanday mahallaga bog'lanmagan
   * paytda. Ro'yxatning o'zi sir emas (mahalla nomlari ommaviy ma'lumot),
   * shuning uchun har qanday autentifikatsiyalangan foydalanuvchi
   * ko'ra oladi.
   */
  async list(query: ListNeighborhoodsQuery): Promise<PaginatedResult<NeighborhoodDto>> {
    const where: Prisma.NeighborhoodWhereInput = {};

    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }

    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    const { skip, take } = toPrismaPagination(query);
    const orderBy = parseSort(query.sort, NEIGHBORHOOD_SORT_FIELDS, {
      field: 'name',
      direction: 'asc',
    });

    const [items, total] = await this.prisma.$transaction([
      this.prisma.neighborhood.findMany({
        where,
        skip,
        take,
        orderBy,
        select: { id: true, name: true, region: true, isActive: true },
      }),
      this.prisma.neighborhood.count({ where }),
    ]);

    return paginated(items, { page: query.page, limit: query.limit, total });
  }

  async getById(id: string): Promise<NeighborhoodDto> {
    const found = await this.prisma.neighborhood.findUnique({
      where: { id },
      select: { id: true, name: true, region: true, isActive: true },
    });

    if (!found) throw AppError.notFound('Mahalla topilmadi');
    return found;
  }

  /**
   * Mahalla mavjud va faolligini tekshiradi.
   *
   * Onboarding'da ishlatiladi: mijoz `isActive=false` mahallaga
   * bog'lanib qolmasin — u mahallada do'kon ko'rsatilmaydi va mijoz
   * "hech narsa ishlamayapti" holatiga tushadi.
   */
  async assertActive(id: string): Promise<void> {
    const found = await this.prisma.neighborhood.findUnique({
      where: { id },
      select: { isActive: true },
    });

    if (!found) throw AppError.notFound('Mahalla topilmadi');

    if (!found.isActive) {
      throw AppError.validation('Bu mahalla hozircha faol emas');
    }
  }
}
