import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Permission } from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';
import { sessionOrIpKey } from '../../shared/utils/rate-limit-key';

const idParamSchema = z.object({ id: z.string().uuid() });

const toggleOnlineSchema = z.object({
  isOnline: z.boolean(),
});

const releaseOrderSchema = z.object({
  reason: z.string().trim().min(1, 'Sababni ko\'rsating').max(500),
});

export async function courierOwnerRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /couriers/me — O'z profilini ko'rish ────────────────────────
  //
  // Ma'lumot ADMIN kiritgan `Courier` yozuvidan keladi (fullName,
  // telefon, transport). Kuryer buni tahrirlay olmaydi — shuning uchun
  // bu faqat GET. `/stores/me` bilan bir xil naqsh.
  fastify.get(
    '/couriers/me',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.COURIER_UPDATE_OWN_STATUS),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.courierService.getMyCourier(auth);
      return reply.send({ data });
    },
  );

  // ── POST /couriers/me/online — Ishni boshlash/tugatish (Smena) ────────
  fastify.post(
    '/couriers/me/online',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.COURIER_UPDATE_OWN_STATUS),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { isOnline } = toggleOnlineSchema.parse(request.body);
      const data = await fastify.courierService.setOnline(auth, isOnline, async (courierId) => {
        return fastify.balanceService.isSufficient({ courierId });
      });
      return reply.send({ data });
    },
  );

  // ── POST /orders/:id/accept — Buyurtmani qabul qilish ───────────────
  fastify.post(
    '/orders/:id/accept',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_ACCEPT),
      ],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.orderService.acceptCourierAssignment(auth, id);
      return reply.send({ data });
    },
  );

  // ── POST /orders/:id/reject-assignment — Buyurtmani rad etish ───────
  fastify.post(
    '/orders/:id/reject-assignment',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_ACCEPT),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.orderService.rejectCourierAssignment(auth, id);
      return reply.send({ data });
    },
  );


  // ── POST /orders/:id/pickup — Buyurtmani do'kondan olish ────────────
  //
  // Shu bosqichdan keyin kuryer buyurtmadan voz kecha olmaydi (release
  // bloklanadi). Statusni o'zgartirmaydi — `pickedUpAt` belgisini qo'yadi.
  fastify.post(
    '/orders/:id/pickup',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_UPDATE_DELIVERY_STATUS),
      ],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.orderService.pickUpOrder(auth, id);
      return reply.send({ data });
    },
  );

  // ── POST /orders/:id/deliver — Yetkazish (Muvaffaqiyatli yakunlash) ──
  fastify.post(
    '/orders/:id/deliver',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_UPDATE_DELIVERY_STATUS),
      ],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.orderService.deliverOrder(auth, id);
      return reply.send({ data });
    },
  );

  // ── POST /orders/:id/release — Voz kechish (boshqa kuryerga qaytarish) ─
  //
  // Do'kondan OLISHDAN OLDIN: buyurtma bekor bo'lmaydi, balki hovuzga
  // qaytib boshqa bo'sh kuryerlarga taklif qilinadi. Do'kondan olingandan
  // keyin bu amal servisda bloklanadi (409).
  fastify.post(
    '/orders/:id/release',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.ORDER_UPDATE_DELIVERY_STATUS),
      ],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { reason } = releaseOrderSchema.parse(request.body);
      const data = await fastify.orderService.releaseOrder(auth, id, reason);
      return reply.send({ data });
    },
  );
}
