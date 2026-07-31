import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RoleName } from '@qorgon/types';
import { getAuth } from '../../plugins/auth.plugin';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

const broadcastSchema = z.object({
  targetRole: z.enum(['ALL', 'STORE_OWNER', 'COURIER', 'CUSTOMER']),
  neighborhoodId: z.string().uuid().optional(),
  message: z.string().trim().min(3, 'Xabar matni kamida 3 belgi').max(1000),
});

export async function adminAnalyticsRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/analytics ──────────────────────────────────────────
  fastify.get(
    '/admin/analytics',
    { preHandler: [fastify.requireAuth, fastify.requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)] },
    async (request, reply) => {
      const auth = getAuth(request);
      const isSuperAdmin = auth.activeRole.role === RoleName.SUPER_ADMIN;
      const neighborhoodId = isSuperAdmin ? auth.activeRole.neighborhoodId ?? undefined : undefined;

      const now = new Date();
      const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);

      const whereBase = neighborhoodId ? { neighborhoodId } : {};

      // 1. Soatbay pik statistikasi (oxirgi 24 soat)
      const last24hOrders = await fastify.prisma.order.findMany({
        where: {
          ...whereBase,
          createdAt: { gte: twentyFourHoursAgo },
        },
        select: { createdAt: true },
      });

      const hourlyMap = new Array(24).fill(0);
      for (const order of last24hOrders) {
        // Tashkent local hour (UTC+5)
        const tashkentHour = new Date(order.createdAt.getTime() + 5 * 60 * 60 * 1000).getUTCHours();
        hourlyMap[tashkentHour] = (hourlyMap[tashkentHour] || 0) + 1;
      }

      const hourlyOrders = hourlyMap.map((count, hour) => ({
        hour: `${String(hour).padStart(2, '0')}:00`,
        count,
      }));

      // 2. TOP 5 Do'konlar (bajarilgan buyurtma soni va savdo hajmi bo'yicha)
      const topStoresRaw = await fastify.prisma.order.groupBy({
        by: ['storeId'],
        where: {
          ...whereBase,
          status: 'COMPLETED',
        },
        _count: { _all: true },
        _sum: { subtotalAmount: true },
        orderBy: { _count: { storeId: 'desc' } },
        take: 5,
      });

      const storeIds = topStoresRaw.map((s) => s.storeId);
      const storeDetails = await fastify.prisma.store.findMany({
        where: { id: { in: storeIds } },
        select: { id: true, name: true },
      });

      const topStores = topStoresRaw.map((s) => {
        const detail = storeDetails.find((d) => d.id === s.storeId);
        return {
          id: s.storeId,
          name: detail?.name ?? 'Noma\'lum do\'kon',
          orderCount: s._count._all,
          revenue: Number(s._sum.subtotalAmount || 0),
        };
      });

      // 3. TOP 5 Kuryerlar (bajarilgan buyurtmalar bo'yicha)
      const topCouriersRaw = await fastify.prisma.order.groupBy({
        by: ['courierId'],
        where: {
          ...whereBase,
          status: 'COMPLETED',
          courierId: { not: null },
        },
        _count: { _all: true },
        orderBy: { _count: { courierId: 'desc' } },
        take: 5,
      });

      const courierIds = topCouriersRaw.map((c) => c.courierId!).filter(Boolean);
      const courierDetails = await fastify.prisma.courier.findMany({
        where: { id: { in: courierIds } },
        select: { id: true, fullName: true },
      });

      const topCouriers = topCouriersRaw.map((c) => {
        const detail = courierDetails.find((d) => d.id === c.courierId);
        return {
          id: c.courierId!,
          fullName: detail?.fullName ?? 'Noma\'lum kuryer',
          deliveredCount: c._count._all,
        };
      });

      // 3.5. TOP 50 Faol Mijozlar (bajarilgan buyurtmalar soni va umumiy sarflangan summa bo'yicha)
      const topCustomersRaw = await fastify.prisma.order.groupBy({
        by: ['customerId'],
        where: {
          ...whereBase,
          status: 'COMPLETED',
        },
        _count: { _all: true },
        _sum: { totalAmount: true },
        orderBy: { _count: { customerId: 'desc' } },
        take: 50,
      });

      const customerUserIds = topCustomersRaw.map((c) => c.customerId);
      const customerUsers = await fastify.prisma.user.findMany({
        where: { id: { in: customerUserIds } },
        select: { id: true, firstName: true, lastName: true, phoneNumber: true, telegramUsername: true },
      });

      const topCustomers = topCustomersRaw.map((c) => {
        const user = customerUsers.find((u) => u.id === c.customerId);
        const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Noma\'lum mijoz';
        return {
          id: c.customerId,
          fullName,
          phoneNumber: user?.phoneNumber ?? null,
          telegramUsername: user?.telegramUsername ?? null,
          orderCount: c._count._all,
          totalSpent: Number(c._sum.totalAmount || 0),
        };
      });

      // 4. Risk Alerts (Xavf-xatarlar)
      const delayedOrdersCount = await fastify.prisma.order.count({
        where: {
          ...whereBase,
          status: 'WAITING_FOR_STORE',
          createdAt: { lte: tenMinutesAgo },
        },
      });

      const lowBalanceStoresCount = await fastify.prisma.balance.count({
        where: {
          store: neighborhoodId ? { neighborhoodId } : { isNot: null },
          amount: { lte: 20000 },
        },
      });

      const lowBalanceCouriersCount = await fastify.prisma.balance.count({
        where: {
          courier: neighborhoodId ? { neighborhoodId } : { isNot: null },
          amount: { lte: 5000 },
        },
      });

      // 5. Control Room Mode stats
      const openStoresCount = await fastify.prisma.store.count({
        where: {
          ...whereBase,
          status: 'ACTIVE',
          isOpen: true,
        },
      });

      const onlineCouriersCount = await fastify.prisma.courier.count({
        where: {
          ...whereBase,
          status: 'ACTIVE',
          isOnline: true,
        },
      });

      const activeDeliveriesCount = await fastify.prisma.order.count({
        where: {
          ...whereBase,
          status: { in: ['WAITING_FOR_STORE', 'STORE_ACCEPTED', 'COURIER_ASSIGNED', 'IN_PROGRESS'] },
        },
      });

      return reply.send({
        data: {
          hourlyOrders,
          topStores,
          topCouriers,
          topCustomers,
          risks: {
            delayedOrdersCount,
            lowBalanceStoresCount,
            lowBalanceCouriersCount,
          },
          controlRoom: {
            openStoresCount,
            onlineCouriersCount,
            activeDeliveriesCount,
          },
        },
      });
    },
  );

  // ── POST /admin/broadcast ─────────────────────────────────────────
  fastify.post(
    '/admin/broadcast',
    { preHandler: [fastify.requireAuth, fastify.requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)] },
    async (request, reply) => {
      const auth = getAuth(request);
      const isSuperAdmin = auth.activeRole.role === RoleName.SUPER_ADMIN;
      const body = broadcastSchema.parse(request.body);

      const targetNeighborhoodId = isSuperAdmin
        ? auth.activeRole.neighborhoodId ?? undefined
        : body.neighborhoodId;

      let uniqueTelegramIds: bigint[] = [];

      if (body.targetRole === 'ALL' && !targetNeighborhoodId) {
        // Butun tizimdagi BARCHA Telegram foydalanuvchilari
        const allUsers = await fastify.prisma.user.findMany({
          where: { telegramId: { not: null }, isBlocked: false },
          select: { telegramId: true },
        });
        uniqueTelegramIds = Array.from(
          new Set(allUsers.map((u) => u.telegramId).filter((tid): tid is bigint => tid !== null)),
        );
      } else {
        const userRoleWhere: any = {
          status: 'ACTIVE',
        };

        if (targetNeighborhoodId) {
          userRoleWhere.neighborhoodId = targetNeighborhoodId;
        }

        if (body.targetRole !== 'ALL') {
          const role = await fastify.prisma.role.findUnique({ where: { name: body.targetRole as RoleName } });
          if (role) {
            userRoleWhere.roleId = role.id;
          }
        }

        const userRoles = await fastify.prisma.userRole.findMany({
          where: userRoleWhere,
          select: {
            user: {
              select: { telegramId: true, isBlocked: true },
            },
          },
        });

        uniqueTelegramIds = Array.from(
          new Set(
            userRoles
              .filter((ur) => !ur.user.isBlocked)
              .map((ur) => ur.user.telegramId)
              .filter((tid): tid is bigint => tid !== null),
          ),
        );
      }

      let sentCount = 0;
      const formattedMessage = `📢 Admin E'loni:\n\n${body.message}`;

      for (const telegramId of uniqueTelegramIds) {
        const ok = await fastify.telegramBotService.sendMessage(Number(telegramId), formattedMessage);
        if (ok) sentCount += 1;
      }

      return reply.send({
        data: {
          targetUsersCount: uniqueTelegramIds.length,
          sentCount,
        },
      });
    },
  );
}
