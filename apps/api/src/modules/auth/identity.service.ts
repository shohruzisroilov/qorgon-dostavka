import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import {
  RoleName,
  UserRoleStatus,
  type CachedIdentity,
  type RoleAssignment,
} from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * Foydalanuvchining rol holatini yuklaydi va cache'laydi.
 *
 * Bu — butun avtorizatsiya tizimining YAGONA HAQIQAT MANBASI. Har bir
 * himoyalangan so'rov shu yerdan o'tadi, shuning uchun ikkita talab bor:
 *   1. TEZ  — har so'rovda DB'ga bormaslik uchun Redis cache
 *   2. YANGI — rol o'zgarganda cache DARHOL invalidatsiya qilinadi
 */
export class IdentityService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: Redis,
    private readonly cacheTtlSeconds: number,
  ) {}

  private cacheKey(userId: string): string {
    return `auth:identity:${userId}`;
  }

  /**
   * Rol yoki bloklanish holati o'zgarganda MAJBURIY chaqiriladi.
   *
   * Buni unutish — eng xavfli xato turi: admin rolni bekor qiladi, lekin
   * foydalanuvchi cache TTL tugaguncha (5 daq) huquqdan foydalanishda davom
   * etadi. Shuning uchun rolga tegadigan har bir servis shu metodni chaqirishi
   * shart (roleAssignment, invite redeem, user block, role suspend).
   */
  async invalidate(userId: string): Promise<void> {
    await this.redis.del(this.cacheKey(userId));
  }

  async loadIdentity(userId: string): Promise<CachedIdentity> {
    const cached = await this.readFromCache(userId);
    if (cached) return cached;

    const identity = await this.loadFromDatabase(userId);

    await this.redis.set(
      this.cacheKey(userId),
      JSON.stringify(identity),
      'EX',
      this.cacheTtlSeconds,
    );

    return identity;
  }

  private async readFromCache(userId: string): Promise<CachedIdentity | null> {
    try {
      const raw = await this.redis.get(this.cacheKey(userId));
      if (!raw) return null;
      return JSON.parse(raw) as CachedIdentity;
    } catch {
      // Cache buzilgan yoki Redis javob bermayapti — bu AUTH'ni to'xtatmasligi
      // kerak. DB'ga tushib ketamiz (graceful degradation). Redis butunlay
      // o'chsa tizim sekinlashadi, lekin ishlashda davom etadi.
      return null;
    }
  }

  private async loadFromDatabase(userId: string): Promise<CachedIdentity> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        telegramId: true,
        isBlocked: true,
        tokenVersion: true,
        userRole: {
          select: {
            id: true,
            status: true,
            neighborhoodId: true,
            storeId: true,
            courierId: true,
            role: { select: { name: true } },
          },
        },
      },
    });

    if (!user) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `Token yaroqli, lekin user topilmadi: ${userId}`,
      );
    }

    const ur = user.userRole;

    // SUSPENDED rol kontekstga UMUMAN tushmaydi — `null` bo'lib qoladi va
    // `resolveActiveRole` so'rovni to'xtatadi. Filtrni bu yerda, DB
    // so'rovida emas, kodda bajaramiz: 1-1 munosabatda Prisma bog'langan
    // yozuvga `where` qo'ya olmaydi.
    const role: RoleAssignment | null =
      ur && ur.status === UserRoleStatus.ACTIVE
        ? {
            userRoleId: ur.id,
            role: ur.role.name as RoleName,
            status: ur.status as UserRoleStatus,
            neighborhoodId: ur.neighborhoodId,
            storeId: ur.storeId,
            courierId: ur.courierId,
          }
        : null;

    return {
      userId: user.id,
      // BigInt JSON.stringify bilan serializatsiya bo'lmaydi — string'ga o'giramiz.
      // Saytdan kiradigan adminda Telegram hisobi bo'lmasligi mumkin.
      telegramId: user.telegramId?.toString() ?? null,
      isBlocked: user.isBlocked,
      tokenVersion: user.tokenVersion,
      role,
      // Rol bor, lekin SUSPENDED — "bloklangan" holatni "rolsiz"dan ajratamiz.
      suspended: ur?.status === UserRoleStatus.SUSPENDED,
    };
  }
}
