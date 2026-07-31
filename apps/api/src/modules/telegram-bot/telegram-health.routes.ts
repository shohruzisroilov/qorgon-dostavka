import type { FastifyInstance } from 'fastify';
import { RoleName } from '@qorgon/types';
import { getAuth } from '../../plugins/auth.plugin';

/**
 * Bot bildirishnomalarining "sog'ligi" — admin uchun.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nima uchun bu ro'yxat bor
 *
 *  Do'konchi botni bloklab qo'ysa, tizim tashqaridan MUTLAQO SOG'LOM
 *  ko'rinadi: buyurtma yaratiladi, WebSocket event chiqadi, jurnalda
 *  xato yo'q. Faqat do'konchida telefon jiringlamaydi va buyurtma
 *  javobsiz turaveradi.
 *
 *  Bu endpoint aynan shu ko'rinmas holatni ro'yxatga aylantiradi —
 *  admin telefon qilib "botni blokdan chiqaring" deb aytishi mumkin.
 * ══════════════════════════════════════════════════════════════════════
 */
export async function telegramHealthRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get(
    '/admin/telegram/unreachable',
    { preHandler: [fastify.requireAuth, fastify.requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)] },
    async (request, reply) => {
      const auth = getAuth(request);

      // Qamrov: SUPER_ADMIN faqat o'z mahallasini ko'radi, ADMIN —
      // hammasini. Admin panelining qolgan qismidagi bilan bir xil qoida.
      const neighborhoodId =
        auth.activeRole.role === RoleName.SUPER_ADMIN
          ? auth.activeRole.neighborhoodId ?? undefined
          : undefined;

      const items = await fastify.telegramReachabilityService.listUnreachable(neighborhoodId);

      return reply.send({ data: items, meta: { total: items.length } });
    },
  );
}
