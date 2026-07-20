import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createInviteCodeSchema,
  listInviteCodesQuerySchema,
  redeemInviteCodeSchema,
  revokeInviteCodeSchema,
  Permission,
} from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';
import { sessionOrIpKey } from '../../shared/utils/rate-limit-key';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function inviteCodeRoutes(fastify: FastifyInstance): Promise<void> {
  // ── POST /invite-codes — kod yaratish ─────────────────────────────
  fastify.post(
    '/',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.INVITE_CREATE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const input = createInviteCodeSchema.parse(request.body);

      const created = await fastify.inviteCodeService.create(auth, input);
      return reply.code(201).send({ data: created });
    },
  );

  // ── GET /invite-codes — ro'yxat ───────────────────────────────────
  fastify.get(
    '/',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.INVITE_CREATE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listInviteCodesQuerySchema.parse(request.query);

      const result = await fastify.inviteCodeService.list(auth, query);
      return reply.send(result);
    },
  );

  // ── GET /invite-codes/:id ─────────────────────────────────────────
  fastify.get(
    '/:id',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.INVITE_CREATE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);

      const inviteCode = await fastify.inviteCodeService.getById(auth, id);
      return reply.send({ data: inviteCode });
    },
  );

  // ── POST /invite-codes/:id/revoke ─────────────────────────────────
  fastify.post(
    '/:id/revoke',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.INVITE_REVOKE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { reason } = revokeInviteCodeSchema.parse(request.body ?? {});

      const updated = await fastify.inviteCodeService.revoke(auth, id, reason);
      return reply.send({ data: updated });
    },
  );

  // ── POST /invite-codes/redeem — kodni faollashtirish ──────────────
  fastify.post(
    '/redeem',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.INVITE_REDEEM),
      ],
      config: {
        // Brute-force himoyasi SESSIYA bo'yicha, IP bo'yicha emas —
        // CGNAT orqasidagi foydalanuvchilar bir-birini bloklamasin
        // (`sessionOrIpKey` izohiga qarang).
        //
        // Kod maydoni 30^8 ≈ 6.5e11. 10/min bilan bitta sessiyadan
        // butun maydonni sinash uchun ~120 million yil kerak bo'ladi.
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
          keyGenerator: sessionOrIpKey,
        },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { code } = redeemInviteCodeSchema.parse(request.body);

      const redeemed = await fastify.inviteCodeService.redeem(auth, code);
      return reply.send({ data: redeemed });
    },
  );
}
