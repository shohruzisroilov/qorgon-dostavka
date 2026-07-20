import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  Permission,
  newPasswordSchema,
  listNeighborhoodsQuerySchema,
  listAllUsersQuerySchema,
} from '@qorgon/shared';
import { RoleName } from '@qorgon/types';
import { Prisma } from '@prisma/client';
import { getAuth } from '../../plugins/auth.plugin';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { paginated, toPrismaPagination } from '../../shared/utils/pagination';

const idParamSchema = z.object({ id: z.string().uuid() });

const createNeighborhoodSchema = z.object({
  name: z.string().min(2).max(100),
  region: z.string().max(100).optional(),
  centerLat: z.string().optional(),
  centerLng: z.string().optional(),
  radiusMeters: z.number().int().positive().optional(),
});

/**
 * Super admin tayinlash — ikki yo'l.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  `existing` — Telegram orqali kirgan mavjud foydalanuvchini
 *               ko'tarish. Unda parol bo'lmaydi va u admin saytiga
 *               kira olmaydi (faqat Mini App).
 *
 *  `new`      — YANGI hisob: login va parol bilan. Telegram hisobi
 *               bo'lishi shart emas. TZ bo'yicha asosiy yo'l shu.
 * ══════════════════════════════════════════════════════════════════════
 */
const addSuperAdminSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('existing'),
    userId: z.string().uuid(),
    neighborhoodId: z.string().uuid(),
  }),
  z.object({
    mode: z.literal('new'),
    neighborhoodId: z.string().uuid(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .min(3, 'Login kamida 3 belgi')
      .max(64)
      .regex(/^[a-z0-9._-]+$/, 'Login faqat harf, raqam, nuqta, tire va _ dan iborat'),
    password: newPasswordSchema,
    firstName: z.string().trim().min(1, 'Ismni kiriting').max(100),
    lastName: z.string().trim().max(100).optional(),
    phoneNumber: z.string().trim().max(32).optional(),
  }),
]);

const resetPasswordSchema = z.object({ password: newPasswordSchema });

const statsQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  neighborhoodId: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  courierId: z.string().uuid().optional(),
});

export async function adminGlobalRoutes(fastify: FastifyInstance): Promise<void> {
  const requireGlobalAdmin = async (request: any) => {
    const auth = getAuth(request);
    if (auth.activeRole.role !== RoleName.ADMIN) {
      throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Ushbu amal faqat Global Admin uchun ruxsat etilgan');
    }
  };

  // ── NEIGHBORHOOD MANAGEMENT ────────────────────────────────────────

  fastify.get(
    '/admin/neighborhoods',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const query = listNeighborhoodsQuerySchema.parse(request.query);

      const where: Prisma.NeighborhoodWhereInput = {};

      if (query.isActive !== undefined) where.isActive = query.isActive;

      if (query.search) {
        where.OR = [
          { name: { contains: query.search, mode: 'insensitive' } },
          { region: { contains: query.search, mode: 'insensitive' } },
        ];
      }

      const { skip, take } = toPrismaPagination(query);

      const [neighborhoods, total] = await fastify.prisma.$transaction([
        fastify.prisma.neighborhood.findMany({
          where,
          skip,
          take,
          orderBy: { name: 'asc' },
        }),
        fastify.prisma.neighborhood.count({ where }),
      ]);

      return reply.send(
        paginated(neighborhoods, { page: query.page, limit: query.limit, total }),
      );
    },
  );

  fastify.post(
    '/admin/neighborhoods',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const body = createNeighborhoodSchema.parse(request.body);
      const created = await fastify.prisma.neighborhood.create({
        data: {
          name: body.name,
          region: body.region ?? null,
          centerLat: body.centerLat ? new Prisma.Decimal(body.centerLat) : null,
          centerLng: body.centerLng ? new Prisma.Decimal(body.centerLng) : null,
          radiusMeters: body.radiusMeters ?? null,
        },
      });
      return reply.code(201).send({ data: created });
    },
  );

  fastify.put(
    '/admin/neighborhoods/:id',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const body = createNeighborhoodSchema.parse(request.body);
      const updated = await fastify.prisma.neighborhood.update({
        where: { id },
        data: {
          name: body.name,
          region: body.region ?? null,
          centerLat: body.centerLat ? new Prisma.Decimal(body.centerLat) : null,
          centerLng: body.centerLng ? new Prisma.Decimal(body.centerLng) : null,
          radiusMeters: body.radiusMeters ?? null,
        },
      });
      return reply.send({ data: updated });
    },
  );

  // ── SUPER ADMIN MANAGEMENT ─────────────────────────────────────────

  fastify.post(
    '/admin/super-admins',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const body = addSuperAdminSchema.parse(request.body);
      const { neighborhoodId } = body;

      const role = await fastify.prisma.role.findUnique({ where: { name: RoleName.SUPER_ADMIN } });
      if (!role) throw AppError.notFound('SUPER_ADMIN roli topilmadi');

      const neighborhood = await fastify.prisma.neighborhood.findUnique({
        where: { id: neighborhoodId },
        select: { id: true },
      });
      if (!neighborhood) throw AppError.notFound('Mahalla topilmadi');

      let userId: string;

      if (body.mode === 'existing') {
        const user = await fastify.prisma.user.findUnique({
          where: { id: body.userId },
          select: { id: true },
        });
        if (!user) throw AppError.notFound('Foydalanuvchi topilmadi');
        userId = user.id;
      } else {
        // Login band emasligini oldindan tekshiramiz — DB xatosi
        // (P2002) o'rniga tushunarli xabar chiqsin.
        const taken = await fastify.prisma.user.findUnique({
          where: { username: body.username },
          select: { id: true },
        });
        if (taken) throw AppError.validation('Bu login allaqachon band');

        const passwordHash = await fastify.passwordService.hash(body.password);

        const created = await fastify.prisma.user.create({
          data: {
            // Telegram hisobi YO'Q — bu hisob faqat sayt uchun.
            telegramId: null,
            username: body.username,
            passwordHash,
            firstName: body.firstName,
            lastName: body.lastName ?? null,
            phoneNumber: body.phoneNumber || null,
          },
          select: { id: true },
        });

        userId = created.id;
      }

      const existing = await fastify.prisma.userRole.findFirst({
        where: { userId, roleId: role.id, neighborhoodId },
      });
      if (existing) {
        throw AppError.validation('Ushbu foydalanuvchi allaqachon ushbu mahallaga Super Admin qilingan');
      }

      const createdRole = await fastify.prisma.userRole.create({
        data: {
          userId,
          roleId: role.id,
          neighborhoodId,
          status: 'ACTIVE',
        },
      });

      return reply.code(201).send({ data: createdRole });
    },
  );

  // ── PAROLNI TIKLASH ────────────────────────────────────────────────
  //
  // Admin super adminning parolini almashtiradi (u unutgan bo'lsa).
  // Eski parol SO'RALMAYDI — admin uni bilmaydi va bilmasligi ham kerak.
  //
  // Parol almashgach `tokenVersion` oshiriladi: barcha mavjud sessiyalar
  // darhol kuchsizlanadi. Aks holda o'g'irlangan token parol
  // o'zgartirilgandan keyin ham ishlab turardi.
  fastify.post(
    '/admin/users/:id/password',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const { password } = resetPasswordSchema.parse(request.body);

      const user = await fastify.prisma.user.findUnique({
        where: { id },
        select: { id: true, username: true },
      });

      if (!user) throw AppError.notFound('Foydalanuvchi topilmadi');

      if (!user.username) {
        throw AppError.validation(
          'Bu hisob saytga kirmaydi (Telegram orqali ishlaydi) — parol o\'rnatib bo\'lmaydi',
        );
      }

      const passwordHash = await fastify.passwordService.hash(password);

      await fastify.prisma.user.update({
        where: { id },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      });

      await fastify.identityService.invalidate(id);

      return reply.send({ success: true });
    },
  );

  fastify.delete(
    '/admin/super-admins/:id',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      await fastify.prisma.userRole.delete({
        where: { id },
      });
      return reply.send({ success: true });
    },
  );

  // ── GET ALL USERS SYSTEM-WIDE ──────────────────────────────────────

  fastify.get(
    '/admin/users/all',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const query = listAllUsersQuerySchema.parse(request.query);

      const where: Prisma.UserWhereInput = {};

      if (query.isBlocked !== undefined) where.isBlocked = query.isBlocked;

      if (query.search) {
        where.OR = [
          { firstName: { contains: query.search, mode: 'insensitive' } },
          { lastName: { contains: query.search, mode: 'insensitive' } },
          { telegramUsername: { contains: query.search, mode: 'insensitive' } },
          { phoneNumber: { contains: query.search } },
          { username: { contains: query.search, mode: 'insensitive' } },
        ];
      }

      const { skip, take } = toPrismaPagination(query);

      const [users, total] = await fastify.prisma.$transaction([
        fastify.prisma.user.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: {
            userRoles: {
              include: {
                role: { select: { name: true } },
                neighborhood: { select: { name: true } },
              },
            },
          },
        }),
        fastify.prisma.user.count({ where }),
      ]);

      return reply.send(
        paginated(
          users.map((u) => ({
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          telegramUsername: u.telegramUsername,
          phoneNumber: u.phoneNumber,
            isBlocked: u.isBlocked,
            createdAt: u.createdAt.toISOString(),
            roles: u.userRoles.map((ur) => ({
              id: ur.id,
              roleName: ur.role.name,
              neighborhoodName: ur.neighborhood?.name ?? null,
              status: ur.status,
            })),
          })),
          { page: query.page, limit: query.limit, total },
        ),
      );
    },
  );

  // ── GLOBAL & DETAILED STATISTICS ───────────────────────────────────

  fastify.get(
    '/admin/stats',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const query = statsQuerySchema.parse(request.query);
      const { startDate, endDate, neighborhoodId, storeId, courierId } = query;

      const where: Prisma.OrderWhereInput = {};
      if (startDate || endDate) {
        where.createdAt = {};
        if (startDate) where.createdAt.gte = new Date(startDate);
        if (endDate) where.createdAt.lte = new Date(endDate);
      }
      if (neighborhoodId) where.neighborhoodId = neighborhoodId;
      if (storeId) where.storeId = storeId;
      if (courierId) where.courierId = courierId;

      const [totalCount, completedCount, cancelledCount, sums] = await Promise.all([
        fastify.prisma.order.count({ where }),
        fastify.prisma.order.count({ where: { ...where, status: 'COMPLETED' } }),
        fastify.prisma.order.count({ where: { ...where, status: 'CANCELLED' } }),
        fastify.prisma.order.aggregate({
          where: { ...where, status: 'COMPLETED' },
          _sum: { subtotalAmount: true, deliveryFee: true },
        }),
      ]);

      const totalRevenue = sums._sum?.subtotalAmount || new Prisma.Decimal(0);
      const totalDeliveryVolume = sums._sum?.deliveryFee || new Prisma.Decimal(0);

      const feeTxWhere: Prisma.BalanceTransactionWhereInput = { type: 'ORDER_FEE' };
      if (startDate || endDate) {
        feeTxWhere.createdAt = {};
        if (startDate) feeTxWhere.createdAt.gte = new Date(startDate);
        if (endDate) feeTxWhere.createdAt.lte = new Date(endDate);
      }
      if (neighborhoodId) {
        feeTxWhere.balance = {
          OR: [
            { store: { neighborhoodId } },
            { courier: { neighborhoodId } },
          ],
        };
      }
      if (storeId) feeTxWhere.balance = { store: { id: storeId } };
      if (courierId) feeTxWhere.balance = { courier: { id: courierId } };

      const feeSumResult = await fastify.prisma.balanceTransaction.aggregate({
        where: feeTxWhere,
        _sum: { amount: true },
      });
      const totalFeesCollected = feeSumResult._sum?.amount || new Prisma.Decimal(0);

      const activeStoresCount = await fastify.prisma.store.count({
        where: {
          status: 'ACTIVE',
          isOpen: true,
          neighborhoodId: neighborhoodId || undefined,
        },
      });

      const activeCouriersCount = await fastify.prisma.courier.count({
        where: {
          status: 'ACTIVE',
          isOnline: true,
          neighborhoodId: neighborhoodId || undefined,
        },
      });

      // 4. Per Courier Stats
      const courierList = await fastify.prisma.courier.findMany({
        where: neighborhoodId ? { neighborhoodId } : undefined,
        select: { id: true, fullName: true, balance: { select: { amount: true } } },
      });

      const courierOrdersGroupBy = await fastify.prisma.order.groupBy({
        by: ['courierId', 'status'],
        where: { ...where, courierId: { not: null } as any },
        _count: { _all: true },
        _sum: { deliveryFee: true },
      });

      const courierStats = courierList.map((c) => {
        const rows = courierOrdersGroupBy.filter((g: any) => g.courierId === c.id);
        const total = rows.reduce((acc, r: any) => acc + (r._count?._all || 0), 0);
        const completed = rows.filter((r: any) => r.status === 'COMPLETED').reduce((acc, r: any) => acc + (r._count?._all || 0), 0);
        const cancelled = rows.filter((r: any) => r.status === 'CANCELLED').reduce((acc, r: any) => acc + (r._count?._all || 0), 0);
        const earnings = rows.filter((r: any) => r.status === 'COMPLETED').reduce((acc, r: any) => acc + Number(r._sum?.deliveryFee || 0), 0);

        return {
          id: c.id,
          fullName: c.fullName,
          balance: c.balance?.amount ? Number(c.balance.amount) : 0,
          totalOrders: total,
          completedOrders: completed,
          cancelledOrders: cancelled,
          earnings,
        };
      });

      // 5. Per Store Stats
      const storeList = await fastify.prisma.store.findMany({
        where: neighborhoodId ? { neighborhoodId } : undefined,
        select: { id: true, name: true, balance: { select: { amount: true } } },
      });

      const storeOrdersGroupBy = await fastify.prisma.order.groupBy({
        by: ['storeId', 'status'],
        where: where,
        _count: { _all: true },
        _sum: { subtotalAmount: true },
      });

      const storeStats = storeList.map((s) => {
        const rows = storeOrdersGroupBy.filter((g: any) => g.storeId === s.id);
        const total = rows.reduce((acc, r: any) => acc + (r._count?._all || 0), 0);
        const completed = rows.filter((r: any) => r.status === 'COMPLETED').reduce((acc, r: any) => acc + (r._count?._all || 0), 0);
        const cancelled = rows.filter((r: any) => r.status === 'CANCELLED').reduce((acc, r: any) => acc + (r._count?._all || 0), 0);
        const sales = rows.filter((r: any) => r.status === 'COMPLETED').reduce((acc, r: any) => acc + Number(r._sum?.subtotalAmount || 0), 0);

        return {
          id: s.id,
          name: s.name,
          balance: s.balance?.amount ? Number(s.balance.amount) : 0,
          totalOrders: total,
          completedOrders: completed,
          cancelledOrders: cancelled,
          sales,
        };
      });

      const storeBalances = await fastify.prisma.balance.aggregate({
        where: { storeId: { not: null } },
        _sum: { amount: true },
      });
      const courierBalances = await fastify.prisma.balance.aggregate({
        where: { courierId: { not: null } },
        _sum: { amount: true },
      });

      return reply.send({
        data: {
          overall: {
            totalOrders: totalCount,
            completedOrders: completedCount,
            cancelledOrders: cancelledCount,
            revenue: Number(totalRevenue),
            deliveryVolume: Number(totalDeliveryVolume),
            feesCollected: Number(totalFeesCollected),
            activeStores: activeStoresCount,
            activeCouriers: activeCouriersCount,
          },
          couriers: courierStats,
          stores: storeStats,
          balances: {
            totalStoreBalance: Number(storeBalances._sum?.amount || 0),
            totalCourierBalance: Number(courierBalances._sum?.amount || 0),
          },
        },
      });
    },
  );
}
