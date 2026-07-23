import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Permission } from '@qorgon/shared';
import { RoleName } from '@qorgon/types';
import { SettingKey } from '@qorgon/database';
import { getAuth } from '../../plugins/auth.plugin';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

const updateSettingsBodySchema = z.object({
  commissionStoreAmount: z.string().regex(/^\d+$/, 'Musbat butun son bo\'lishi kerak'),
  commissionCourierAmount: z.string().regex(/^\d+$/, 'Musbat butun son bo\'lishi kerak'),
  orderConfirmTimeoutMinutes: z.string().regex(/^\d+$/, 'Musbat butun son bo\'lishi kerak'),
  orderDeliveryFee: z.string().regex(/^\d+$/, 'Musbat butun son bo\'lishi kerak'),
});

/**
 * Kim qaysi qatlamni ko'radi va yozadi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  ADMIN      → global standart (`neighborhoodId = null`)
 *  SUPER_ADMIN → FAQAT o'z mahallasi
 *
 *  Qamrov `auth.activeRole` dan olinadi, so'rov tanasidan EMAS. Aks
 *  holda super admin `neighborhoodId` ni almashtirib, boshqa mahalla
 *  yoki global tarifni o'zgartira olardi — bu butun tizim komissiyasini
 *  boshqarish demakdir.
 * ══════════════════════════════════════════════════════════════════════
 */
function resolveScope(request: Parameters<typeof getAuth>[0]): string | null {
  const auth = getAuth(request);

  if (auth.activeRole.role === RoleName.ADMIN) return null;

  const neighborhoodId = auth.activeRole.neighborhoodId;

  if (!neighborhoodId) {
    throw new AppError({
      statusCode: 403,
      code: ErrorCode.OUT_OF_SCOPE,
      message: 'Rolingiz mahallaga biriktirilmagan',
      internalDetail: `user=${auth.userId} rol=${auth.activeRole.role} neighborhoodId=null`,
    });
  }

  return neighborhoodId;
}

export async function adminSettingsRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/settings ──────────────────────────────────────────
  //
  // SUPER_ADMIN o'z mahallasining AMALDAGI qiymatlarini ko'radi:
  // o'zi belgilamagan kalitlar global standartdan tushadi. Ya'ni
  // ekranda har doim "hozir nima kuchda" ko'rinadi, bo'sh maydon emas.
  fastify.get(
    '/admin/settings',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.SETTINGS_MANAGE),
      ],
    },
    async (request, reply) => {
      const data = await fastify.settingsService.getPublic(resolveScope(request));
      return reply.send({ data });
    },
  );

  // ── PUT /admin/settings ──────────────────────────────────────────
  fastify.put(
    '/admin/settings',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.SETTINGS_MANAGE),
      ],
    },
    async (request, reply) => {
      const body = updateSettingsBodySchema.parse(request.body);
      const scope = resolveScope(request);

      await fastify.settingsService.updateSetting(
        SettingKey.COMMISSION_STORE_AMOUNT,
        body.commissionStoreAmount,
        scope,
      );
      await fastify.settingsService.updateSetting(
        SettingKey.COMMISSION_COURIER_AMOUNT,
        body.commissionCourierAmount,
        scope,
      );
      await fastify.settingsService.updateSetting(
        SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES,
        body.orderConfirmTimeoutMinutes,
        scope,
      );
      await fastify.settingsService.updateSetting(
        SettingKey.ORDER_DELIVERY_FEE,
        body.orderDeliveryFee,
        scope,
      );

      const data = await fastify.settingsService.getPublic(scope);
      return reply.send({ data });
    },
  );
}
