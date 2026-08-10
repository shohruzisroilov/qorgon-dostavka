import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  Permission,
  cancelOrderSchema,
  createOrderSchema,
  listNeighborhoodsQuerySchema,
  listOrdersQuerySchema,
  listStoresQuerySchema,
  markReadyOrderSchema,
  updateSubtotalOrderSchema,
  createOrderReviewSchema,
  rejectOrderSchema,
  updateMyProfileSchema,
} from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';
import { sessionOrIpKey } from '../../shared/utils/rate-limit-key';

const idParamSchema = z.object({ id: z.string().uuid() });

/**
 * Neighborhoods · Users · Stores · Orders route'lari.
 *
 * Ular bitta faylda, chunki hammasi CUSTOMER oqimini ta'minlaydi va
 * bir-biriga zich bog'langan. Modul o'sganda ajratiladi.
 */
export async function customerRoutes(fastify: FastifyInstance): Promise<void> {
  // ═════════════════════════════════════════════════════════════════
  // NEIGHBORHOODS
  // ═════════════════════════════════════════════════════════════════

  fastify.get(
    '/neighborhoods',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      // Permission tekshiruvi yo'q — mahalla ro'yxati onboarding'da
      // kerak, ya'ni foydalanuvchi hali hech qanday mahallaga
      // bog'lanmagan paytda. Ro'yxatning o'zi sir emas.
      const query = listNeighborhoodsQuerySchema.parse(request.query);
      const result = await fastify.neighborhoodService.list(query);
      return reply.send(result);
    },
  );

  fastify.get(
    '/neighborhoods/:id',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.neighborhoodService.getById(id);
      return reply.send({ data });
    },
  );

  // ═════════════════════════════════════════════════════════════════
  // USERS — profil va onboarding
  // ═════════════════════════════════════════════════════════════════

  fastify.get('/users/me', { preHandler: [fastify.requireAuth] }, async (request, reply) => {
    const auth = getAuth(request);
    const data = await fastify.userService.getMyProfile(auth);
    return reply.send({ data });
  });

  fastify.patch(
    '/users/me',
    {
      preHandler: [fastify.requireAuth],
      config: {
        // Profil yangilash tez-tez chaqirilmaydi; telefon raqamini
        // sinab ko'rish (enumeration) urinishlarini ham cheklaydi.
        rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const input = updateMyProfileSchema.parse(request.body);
      const data = await fastify.userService.updateMyProfile(auth, input);
      return reply.send({ data });
    },
  );

  /**
   * Qurilma push tokenini bog'laydi yoki uzadi.
   *
   * `token: null` — ilovadan chiqish. Uzish tokenning O'ZI bo'yicha
   * bajariladi (`clearExpoPushToken`), chunki chiqayotgan odamning
   * boshqa telefoni ham bo'lishi mumkin.
   */
  fastify.patch(
    '/users/me/push-token',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const auth = getAuth(request);
      const { token } = z
        .object({ token: z.string().min(10).nullable() })
        .parse(request.body);

      if (token === null) {
        // Chiqayotgan odam faqat O'Z tokenini uza oladi: aks holda
        // begona token yuborib, boshqaning telefonini jim qildirish
        // mumkin bo'lardi.
        const me = await fastify.userService.getExpoPushToken(auth.userId);
        if (me) await fastify.userService.clearExpoPushToken(me);
      } else {
        await fastify.userService.updateExpoPushToken(auth.userId, token);
      }

      return reply.send({ success: true });
    },
  );

  // ═════════════════════════════════════════════════════════════════
  // STORES
  // ═════════════════════════════════════════════════════════════════

  fastify.get(
    '/stores',
    { preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.STORE_READ)] },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listStoresQuerySchema.parse(request.query);
      const result = await fastify.storeService.list(auth, query);
      return reply.send(result);
    },
  );

  fastify.get(
    '/stores/:id',
    { preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.STORE_READ)] },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.storeService.getById(auth, id);
      return reply.send({ data });
    },
  );

  // ═════════════════════════════════════════════════════════════════
  // ORDERS
  // ═════════════════════════════════════════════════════════════════

  fastify.post(
    '/orders',
    {
      preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.ORDER_CREATE)],
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: sessionOrIpKey },
      },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const input = createOrderSchema.parse(request.body);
      const data = await fastify.orderService.create(auth, input);
      return reply.code(201).send({ data });
    },
  );

  fastify.get(
    '/orders',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const auth = getAuth(request);
      const query = listOrdersQuerySchema.parse(request.query);
      // Qamrov servisda rol bo'yicha majburlanadi — permission
      // tekshiruvi bu yerda ortiqcha bo'lardi (har rol o'zinikini ko'radi).
      const result = await fastify.orderService.list(auth, query);
      return reply.send(result);
    },
  );

  fastify.get(
    '/orders/:id',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.orderService.getById(auth, id);
      return reply.send({ data });
    },
  );

  fastify.post(
    '/orders/:id/cancel',
    {
      preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.ORDER_CANCEL_OWN)],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { reason } = cancelOrderSchema.parse(request.body ?? {});
      const data = await fastify.orderService.cancelByCustomer(auth, id, reason);
      return reply.send({ data });
    },
  );

  fastify.post(
    '/orders/:id/review',
    {
      preHandler: [fastify.requireAuth],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const input = createOrderReviewSchema.parse(request.body);
      const data = await fastify.orderService.createOrderReview(auth, id, input);
      return reply.send({ data });
    },
  );

  // ── Do'konchi amallari ──────────────────────────────────────────

  // Do'kon buyurtmani DARHOL qabul qiladi — summa kiritilmaydi, taymer
  // to'xtaydi. Summa keyin "/ready" bosqichida beriladi.
  fastify.post(
    '/orders/:id/confirm',
    {
      preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.ORDER_CONFIRM)],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const data = await fastify.orderService.confirmByStore(auth, id);
      return reply.send({ data });
    },
  );

  fastify.post(
    '/orders/:id/ready',
    {
      preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.ORDER_CONFIRM)],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { subtotalAmount } = markReadyOrderSchema.parse(request.body ?? {});
      const data = await fastify.orderService.markReadyByStore(auth, id, subtotalAmount);
      return reply.send({ data });
    },
  );

  fastify.post(
    '/orders/:id/subtotal',
    {
      preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.ORDER_CONFIRM)],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { subtotalAmount } = updateSubtotalOrderSchema.parse(request.body);
      const data = await fastify.orderService.updateSubtotalByStore(auth, id, subtotalAmount);
      return reply.send({ data });
    },
  );

  fastify.post(
    '/orders/:id/reject',
    {
      preHandler: [fastify.requireAuth, fastify.requirePermission(Permission.ORDER_REJECT)],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { reason } = rejectOrderSchema.parse(request.body);
      const data = await fastify.orderService.rejectByStore(auth, id, reason);
      return reply.send({ data });
    },
  );

  // Do'kon egasi daromad statistikasi va mijozlar ro'yxati
  fastify.get(
    '/store/analytics',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.orderService.getStoreAnalytics(auth);
      return reply.send({ data });
    },
  );

  // Kuryer daromad statistikasi
  fastify.get(
    '/courier/analytics',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.orderService.getCourierAnalytics(auth);
      return reply.send({ data });
    },
  );

  // ═════════════════════════════════════════════════════════════════
  // SETTINGS (ochiq qism)
  // ═════════════════════════════════════════════════════════════════

  // Foydalanuvchi O'Z MAHALLASI tariflarini ko'radi — global
  // standartni emas. Rol mahallaga biriktirilmagan bo'lsa (masalan
  // onboarding tugallanmagan mijoz) global qiymatlar qaytadi.
  fastify.get(
    '/settings/public',
    { preHandler: [fastify.requireAuth] },
    async (request, reply) => {
      const auth = getAuth(request);
      const data = await fastify.settingsService.getPublic(
        auth.activeRole.neighborhoodId ?? null,
      );
      return reply.send({ data });
    },
  );
}
