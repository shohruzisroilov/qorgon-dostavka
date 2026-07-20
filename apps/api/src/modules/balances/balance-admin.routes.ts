import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { Permission } from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';

const idParamSchema = z.object({ id: z.string().uuid() });

const adjustBalanceBodySchema = z.object({
  amount: z.string().refine((val) => {
    try {
      const d = new Prisma.Decimal(val);
      return d.greaterThan(0);
    } catch {
      return false;
    }
  }, "Summa noldan katta va haqiqiy son bo'lishi kerak"),
  type: z.enum(['CREDIT', 'DEBIT', 'ORDER_FEE', 'ADMIN_ADJUSTMENT']),
  direction: z.enum(['CREDIT', 'DEBIT']),
  note: z.string().max(255).optional(),
});

export async function balanceAdminRoutes(fastify: FastifyInstance): Promise<void> {
  // ── POST /balances/:id/adjust — Admin balansni o'zgartiradi ──────────
  fastify.post(
    '/balances/:id/adjust',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.BALANCE_ADJUST),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const body = adjustBalanceBodySchema.parse(request.body);

      const result = await fastify.balanceService.adjustBalance(auth, id, body);
      return reply.send({ data: result });
    },
  );
}
