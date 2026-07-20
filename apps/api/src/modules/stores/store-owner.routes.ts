import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  Permission,
  assignCourierSchema,
  paginationQuerySchema,
} from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';
import { sessionOrIpKey } from '../../shared/utils/rate-limit-key';

const idParamSchema = z.object({ id: z.string().uuid() });

const listCouriersQuerySchema = paginationQuerySchema.extend({
  onlineOnly: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
});

export async function storeOwnerRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /stores/me — O'z do'konini ko'rish ──────────────────────────
  fastify.get(
    '/stores/me',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.STORE_MANAGE_OWN),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.storeService.getMyStore(auth);
      return reply.send({ data });
    },
  );

  // ── POST /stores/me/open — Smenani boshlash ───────────────────────
  fastify.post(
    '/stores/me/open',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.STORE_MANAGE_OWN),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.storeService.startWork(auth, async (storeId) => {
        return fastify.balanceService.isSufficient({ storeId });
      });
      return reply.send({ data });
    },
  );

  // ── POST /stores/me/close — Smenani yakunlash ──────────────────────
  fastify.post(
    '/stores/me/close',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.STORE_MANAGE_OWN),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.storeService.endWork(auth);
      return reply.send({ data });
    },
  );

  // ── GET /balances/me — O'z balansini ko'rish ────────────────────────
  fastify.get(
    '/balances/me',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.BALANCE_READ_OWN),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.balanceService.getMyBalance(auth);
      return reply.send({ data });
    },
  );

  // ── GET /balances/me/transactions — Tranzaksiyalar tarixi ────────────
  fastify.get(
    '/balances/me/transactions',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.BALANCE_READ_OWN),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = paginationQuerySchema.parse(request.query);
      const result = await fastify.balanceService.getMyTransactions(auth, query);
      return reply.send(result);
    },
  );

  // ── GET /couriers — Faol kuryerlarni ko'rish ────────────────────────
  fastify.get(
    '/couriers',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.COURIER_READ_NEIGHBORHOOD),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listCouriersQuerySchema.parse(request.query);
      const result = await fastify.courierService.listForAssignment(auth, query);
      return reply.send(result);
    },
  );

  // ── POST /orders/:id/assign-courier — Kuryerni biriktirish ──────────
  fastify.post(
    '/orders/:id/assign-courier',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_ASSIGN_COURIER),
      ],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { courierId } = assignCourierSchema.parse(request.body);

      const data = await fastify.orderService.assignCourier(auth, id, courierId, async (params) => {
        return fastify.courierService.assertAssignable(params);
      });

      return reply.send({ data });
    },
  );
}
