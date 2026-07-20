import type { PrismaClient } from '@prisma/client';
import { UserRoleStatus, type AuthContext, type RoleAssignmentDto } from '@qorgon/types';
import { getPermissionsForRole } from '@qorgon/shared';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { IdentityService } from '../auth/identity.service';

export interface SwitchRoleResult {
  activeRole: RoleAssignmentDto;
  permissions: string[];
}

export class RoleSwitchService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly identityService: IdentityService,
  ) {}

  /**
   * Doimiy rol almashtirish.
   *
   * ═══════════════════════════════════════════════════════════════════
   *  BU YERDA HECH QANDAY YANGI HUQUQ BERILMAYDI.
   * ═══════════════════════════════════════════════════════════════════
   *
   * Metod faqat `User.activeUserRoleId` maydonini ALLAQACHON MAVJUD
   * `UserRole` yozuvlaridan biriga ko'chiradi. Yangi `UserRole` yaratish
   * butunlay boshqa jarayon (invite code yoki SUPER_ADMIN amali) va u
   * hech qachon shu endpoint orqali sodir bo'lmaydi.
   *
   * Tekshiruvlar:
   *   1. So'ralgan userRoleId shu userga tegishlimi?  ← EGALIK
   *   2. U ACTIVE statusdami?                          ← SUSPENDED bloklanadi
   */
  async switchRole(auth: AuthContext, targetUserRoleId: string): Promise<SwitchRoleResult> {
    // `auth.roles` — allaqachon DB'dan yuklangan va faqat ACTIVE rollarni
    // o'z ichiga oladi. Shuning uchun bu ro'yxatdan qidirish egalik va
    // status tekshiruvini bir vaqtda bajaradi.
    const target = auth.roles.find((r) => r.userRoleId === targetUserRoleId);

    if (!target) {
      // MUHIM: "topilmadi" va "sizga tegishli emas" — bir xil javob.
      // Farqlansa, hujumchi userRoleId'larni sinab, tizimda qaysi rollar
      // mavjudligini aniqlab olishi mumkin edi.
      throw AppError.forbidden(
        ErrorCode.ROLE_NOT_ASSIGNED,
        'Bu rol sizga biriktirilmagan yoki faol emas',
        `user=${auth.userId} userRoleId=${targetUserRoleId} ga o'tishga urindi; ` +
          `mavjud: ${auth.roles.map((r) => r.userRoleId).join(',')}`,
      );
    }

    // Ikkilamchi himoya: `auth.roles` cache'dan kelgan bo'lishi mumkin,
    // shuning uchun yozishdan oldin DB holatini qayta tasdiqlaymiz.
    // `updateMany` sharti bilan — agar rol shu oraliqda suspend qilingan
    // bo'lsa, yozuv sodir bo'lmaydi.
    const result = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.userRole.findFirst({
        where: {
          id: targetUserRoleId,
          userId: auth.userId,
          status: UserRoleStatus.ACTIVE,
        },
        select: { id: true },
      });

      if (!fresh) {
        throw AppError.forbidden(
          ErrorCode.ROLE_SUSPENDED,
          'Bu rol endi faol emas',
          `userRoleId=${targetUserRoleId} DB'da ACTIVE emas (cache eskirgan edi)`,
        );
      }

      await tx.user.update({
        where: { id: auth.userId },
        data: { activeUserRoleId: fresh.id },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: auth.userId,
          action: 'ROLE_SWITCHED',
          entityType: 'UserRole',
          entityId: fresh.id,
          metadata: {
            fromUserRoleId: auth.activeRole.userRoleId,
            fromRole: auth.activeRole.role,
            toUserRoleId: fresh.id,
            toRole: target.role,
          },
        },
      });

      return fresh;
    });

    // Cache'ni tozalash SHART — aks holda keyingi so'rovlar TTL tugaguncha
    // eski `defaultUserRoleId`ni ko'radi va almashtirish "ishlamagandek" bo'ladi.
    await this.identityService.invalidate(auth.userId);

    const neighborhood = target.neighborhoodId
      ? await this.prisma.neighborhood.findUnique({
          where: { id: target.neighborhoodId },
          select: { name: true },
        })
      : null;

    return {
      activeRole: {
        userRoleId: result.id,
        role: target.role,
        neighborhoodId: target.neighborhoodId,
        neighborhoodName: neighborhood?.name ?? null,
        storeId: target.storeId,
        courierId: target.courierId,
      },
      permissions: [...getPermissionsForRole(target.role)],
    };
  }
}
