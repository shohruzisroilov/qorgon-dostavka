import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Permission, listOrdersQuerySchema, cancelOrderSchema } from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';

const idParamSchema = z.object({ id: z.string().uuid() });

export async function adminOrderRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/orders — Neighborhood orders list ──────────────────
  fastify.get(
    '/admin/orders',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_READ_NEIGHBORHOOD),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listOrdersQuerySchema.parse(request.query);
      const result = await fastify.orderService.list(auth, query);
      return reply.send(result);
    },
  );

  // ── POST /admin/orders/:id/cancel — Admin bekor qilishi ────────────
  fastify.post(
    '/admin/orders/:id/cancel',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_CANCEL_ANY),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { reason } = cancelOrderSchema.parse(request.body ?? {});

      const result = await fastify.orderService.cancelByAdmin(auth, id, reason || 'Admin bekor qildi');
      return reply.send({ data: result });
    },
  );
}
