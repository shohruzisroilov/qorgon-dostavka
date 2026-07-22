import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Permission, listCouriersQuerySchema, phoneNumberSchema } from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';

const idParamSchema = z.object({ id: z.string().uuid() });

const createCourierBodySchema = z.object({
  fullName: z.string().min(2).max(100),
  vehicleType: z.string().max(50).optional(),
  // MUHIM: aynan `phoneNumberSchema` — erkin matn EMAS. Kuryer aynan shu
  // raqam orqali haqiqiy foydalanuvchiga bog'lanadi (role-claim.service.ts),
  // shuning uchun ikkala tomon ham bir xil `+998XXXXXXXXX` ko'rinishida
  // saqlanishi shart. Aks holda taqqoslash jimgina ishlamay qo'yadi.
  phoneNumber: phoneNumberSchema.optional(),
  neighborhoodId: z.string().uuid(),
});

const updateCourierBodySchema = z.object({
  fullName: z.string().min(2).max(100),
  vehicleType: z.string().max(50).optional(),
  // MUHIM: aynan `phoneNumberSchema` — erkin matn EMAS. Kuryer aynan shu
  // raqam orqali haqiqiy foydalanuvchiga bog'lanadi (role-claim.service.ts),
  // shuning uchun ikkala tomon ham bir xil `+998XXXXXXXXX` ko'rinishida
  // saqlanishi shart. Aks holda taqqoslash jimgina ishlamay qo'yadi.
  phoneNumber: phoneNumberSchema.optional(),
});

const updateCourierStatusSchema = z.object({
  // `CourierStatus` Prisma enum'ida faqat ACTIVE va INACTIVE bor —
  // `SUSPENDED` bu yerdan olib tashlandi, sababi `admin-store.routes.ts`
  // dagi bilan bir xil.
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

export async function adminCourierRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/couriers — Kuryerlarni ro'yxatdan o'tkazish ──────────
  fastify.get(
    '/admin/couriers',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          Permission.COURIER_READ_NEIGHBORHOOD,
          Permission.COURIER_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listCouriersQuerySchema.parse(request.query);
      const result = await fastify.courierService.listForAssignment(auth, {
        ...query,
        // Admin ro'yxati: onlayn bo'lmaganlar ham, bloklanganlar ham
        // ko'rinadi — aks holda bloklangan kuryerni blokdan ochib
        // bo'lmasdi.
        onlineOnly: false,
        activeOnly: false,
        // Admin har bir kuryer balansini ko'radi.
        includeBalance: true,
      });
      return reply.send(result);
    },
  );

  // ── POST /admin/couriers — Yangi kuryer yaratish ───────────────────
  fastify.post(
    '/admin/couriers',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.COURIER_CREATE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const body = createCourierBodySchema.parse(request.body);
      const result = await fastify.courierService.create(auth, body);
      return reply.code(201).send({ data: result });
    },
  );

  // ── PUT /admin/couriers/:id — Kuryerni tahrirlash ──────────────────
  fastify.put(
    '/admin/couriers/:id',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          Permission.COURIER_MANAGE_NEIGHBORHOOD,
          Permission.COURIER_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const body = updateCourierBodySchema.parse(request.body);
      const result = await fastify.courierService.update(auth, id, body);
      return reply.send({ data: result });
    },
  );

  // ── POST /admin/couriers/:id/status — Bloklash / Faollashtirish ─────
  fastify.post(
    '/admin/couriers/:id/status',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          Permission.COURIER_MANAGE_NEIGHBORHOOD,
          Permission.COURIER_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { status } = updateCourierStatusSchema.parse(request.body);
      const result = await fastify.courierService.updateStatus(auth, id, status);
      return reply.send({ data: result });
    },
  );

  // ── DELETE /admin/couriers/:id — Kuryerni o'chirish ─────────────────
  fastify.delete(
    '/admin/couriers/:id',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requireAnyPermission(
          Permission.COURIER_MANAGE_NEIGHBORHOOD,
          Permission.COURIER_MANAGE_ALL,
        ),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const query = z.object({
        force: z
          .union([z.literal('true'), z.literal('false')])
          .transform((v) => v === 'true')
          .optional(),
      }).parse(request.query);
      const result = await fastify.courierService.remove(auth, id, query.force);
      return reply.send({ data: result });
    },
  );
}
