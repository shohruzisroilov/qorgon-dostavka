import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Permission, listStoresQuerySchema, phoneNumberSchema } from '@qorgon/shared';
import { StoreStatus } from '@qorgon/types';
import { getAuth } from '../../plugins/auth.plugin';

const idParamSchema = z.object({ id: z.string().uuid() });

const createStoreBodySchema = z.object({
  name: z.string().min(2).max(100),
  category: z.string().max(50).optional(),
  address: z.string().max(200).optional(),
  // MUHIM: aynan `phoneNumberSchema` — erkin matn EMAS. Do'kon aynan shu
  // raqam orqali egasiga bog'lanadi (role-claim.service.ts), shuning uchun
  // ikkala tomon ham bir xil `+998XXXXXXXXX` ko'rinishida saqlanishi shart.
  phoneNumber: phoneNumberSchema.optional(),
  neighborhoodId: z.string().uuid(),
});

const updateStoreBodySchema = z.object({
  name: z.string().min(2).max(100),
  category: z.string().max(50).optional(),
  address: z.string().max(200).optional(),
  // MUHIM: aynan `phoneNumberSchema` — erkin matn EMAS. Do'kon aynan shu
  // raqam orqali egasiga bog'lanadi (role-claim.service.ts), shuning uchun
  // ikkala tomon ham bir xil `+998XXXXXXXXX` ko'rinishida saqlanishi shart.
  phoneNumber: phoneNumberSchema.optional(),
});

const updateStoreStatusSchema = z.object({
  // `SUSPENDED` ATAYLAB yo'q: `StoreStatus` Prisma enum'ida faqat
  // ACTIVE va INACTIVE bor. Ilgari bu ro'yxatda `SUSPENDED` ham
  // turardi — Zod uni o'tkazib yuborar, keyin Prisma yozuvda
  // "invalid input value for enum" bilan yiqilardi. Ya'ni do'konni
  // bloklash umuman ishlamasdi. Rol holati (`UserRoleStatus`) esa
  // haqiqatan `SUSPENDED` ishlatadi — chalkashlik shundan kelib chiqqan.
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

export async function adminStoreRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/stores — Do'konlarni ro'yxatdan o'tkazish ────────────
  fastify.get(
    '/admin/stores',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.STORE_READ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listStoresQuerySchema.parse(request.query);
      const result = await fastify.storeService.list(auth, query);
      return reply.send(result);
    },
  );

  // ── POST /admin/stores — Yangi do'kon yaratish ─────────────────────
  fastify.post(
    '/admin/stores',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.STORE_CREATE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const body = createStoreBodySchema.parse(request.body);
      const result = await fastify.storeService.create(auth, body);
      return reply.code(201).send({ data: result });
    },
  );

  // ── PUT /admin/stores/:id — Do'konni tahrirlash ────────────────────
  fastify.put(
    '/admin/stores/:id',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          // SUPER_ADMIN o'z mahallasida, ADMIN esa tizim bo'ylab.
          // Qamrov keyin `assertNeighborhoodScope` bilan tekshiriladi.
          Permission.STORE_MANAGE_NEIGHBORHOOD,
          Permission.STORE_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const body = updateStoreBodySchema.parse(request.body);
      const result = await fastify.storeService.update(auth, id, body);
      return reply.send({ data: result });
    },
  );

  // ── POST /admin/stores/:id/status — Bloklash / Faollashtirish ───────
  fastify.post(
    '/admin/stores/:id/status',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          // SUPER_ADMIN o'z mahallasida, ADMIN esa tizim bo'ylab.
          // Qamrov keyin `assertNeighborhoodScope` bilan tekshiriladi.
          Permission.STORE_MANAGE_NEIGHBORHOOD,
          Permission.STORE_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { status } = updateStoreStatusSchema.parse(request.body);
      const result = await fastify.storeService.updateStatus(auth, id, status as StoreStatus);
      return reply.send({ data: result });
    },
  );

  // ── DELETE /admin/stores/:id — Do'konni o'chirish ──────────────────
  fastify.delete(
    '/admin/stores/:id',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          // SUPER_ADMIN o'z mahallasida, ADMIN esa tizim bo'ylab.
          // Qamrov servis ichida tekshiriladi.
          Permission.STORE_MANAGE_NEIGHBORHOOD,
          Permission.STORE_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const result = await fastify.storeService.remove(auth, id);
      return reply.send({ data: result });
    },
  );
}
