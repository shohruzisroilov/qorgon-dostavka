import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RoleName } from '@qorgon/types';
import { getAuth } from '../../plugins/auth.plugin';

const broadcastSchema = z.object({
  targetRole: z.enum(['ALL', 'STORE_OWNER', 'COURIER', 'CUSTOMER']),
  neighborhoodId: z.string().uuid().optional(),
  message: z.string().trim().min(3, 'Xabar matni kamida 3 belgi').max(1000),
});

/**
 * Analitika filtrlari — `/admin/stats` bilan AYNAN bir xil.
 *
 * Ilgari bu endpoint hech qanday parametr olmasdi. Natijada admin
 * panelda "1–31 yanvar" deb qo'yganda sahifaning tepasi (StatsTab)
 * o'zgarardi, pastki qismi (analitika) esa BUTUN TARIX bo'yicha
 * qolaverardi — bitta ekranda ikki xil davr. Buni sezish qiyin, chunki
 * ikkala blok ham bir xil ko'rinadi.
 */
const analyticsQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  neighborhoodId: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  courierId: z.string().uuid().optional(),
});

export async function adminAnalyticsRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/analytics ──────────────────────────────────────────
  fastify.get(
    '/admin/analytics',
    { preHandler: [fastify.requireAuth, fastify.requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)] },
    async (request, reply) => {
      const auth = getAuth(request);
      const isSuperAdmin = auth.activeRole.role === RoleName.SUPER_ADMIN;
      const query = analyticsQuerySchema.parse(request.query);

      /*
        Mahalla qamrovi ROLDAN kelib chiqadi, so'rovdan emas.

        SUPER_ADMIN har doim o'z mahallasiga qulflanadi — u `?
        neighborhoodId=` yuborib boshqa mahallaning raqamlarini
        ko'ra olmasligi kerak. Global ADMIN esa xohlagan mahallani
        tanlashi yoki umuman tanlamasligi (butun tizim) mumkin.
      */
      const neighborhoodId = isSuperAdmin
        ? auth.activeRole.neighborhoodId ?? undefined
        : query.neighborhoodId;

      const now = new Date();
      const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);

      const from = query.startDate ? new Date(query.startDate) : undefined;
      const to = query.endDate ? new Date(query.endDate) : undefined;

      /*
        Qamrov (mahalla/do'kon/kuryer) va DAVR ataylab ajratilgan.

        Qamrov "hozirgi holat" bloklariga ham tegishli: ochiq do'konlar
        soni mahalla bo'yicha cheklanishi kerak. Davr esa TEGMAYDI —
        "hozir nechta kuryer onlayn" degan savolga o'tgan oyning
        sanasi ta'sir qilmaydi.
      */
      const scopeWhere = {
        ...(neighborhoodId ? { neighborhoodId } : {}),
        ...(query.storeId ? { storeId: query.storeId } : {}),
        ...(query.courierId ? { courierId: query.courierId } : {}),
      };

      const periodWhere =
        from || to
          ? {
              createdAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {};

      /** Davrga bog'liq bloklar uchun (top ro'yxatlar, pik soatlar). */
      const orderWhere = { ...scopeWhere, ...periodWhere };

      /*
        Do'kon va kuryer jadvallari uchun qamrov ALOHIDA yoziladi.

        `Order` da bular begona kalit (`storeId`), `Store` da esa
        birlamchi kalit (`id`) — bir xil obyektni ikkalasiga berib
        bo'lmaydi.
      */
      const storeScope = {
        ...(neighborhoodId ? { neighborhoodId } : {}),
        ...(query.storeId ? { id: query.storeId } : {}),
      };
      const courierScope = {
        ...(neighborhoodId ? { neighborhoodId } : {}),
        ...(query.courierId ? { id: query.courierId } : {}),
      };

      /*
        1. PIK SOATLAR — davr ichidagi buyurtmalar sutka soatlari
        bo'yicha yig'iladi.

        Ilgari bu "oxirgi 24 soat" edi, lekin natija 00:00 dan 23:00
        gacha tartibda chizilardi — ya'ni kechagi kech bilan bugungi
        erta yonma-yon tushardi va grafik vaqt o'qi bo'yicha yolg'on
        gapirardi. Davr bo'yicha yig'ilganda esa 00→23 tartibi AYNAN
        to'g'ri: bu vaqt o'qi emas, sutka profili.

        Soat JS tomonda hisoblanadi: Prisma `createdAt` ni har doim UTC
        `Date` qilib beradi, O'zbekiston esa yil bo'yi UTC+5 (yozgi
        vaqt yo'q). SQL tomonda `AT TIME ZONE` ustun turiga bog'liq
        bo'lib qolardi.
      */
      const periodOrders = await fastify.prisma.order.findMany({
        where: orderWhere,
        select: { createdAt: true },
      });

      const hourlyMap = Array.from({ length: 24 }, () => 0);
      for (const order of periodOrders) {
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
          ...orderWhere,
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
          ...orderWhere,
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
          ...orderWhere,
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
          ...scopeWhere,
          status: 'WAITING_FOR_STORE',
          createdAt: { lte: tenMinutesAgo },
        },
      });

      const lowBalanceStoresCount = await fastify.prisma.balance.count({
        where: {
          store: Object.keys(storeScope).length ? storeScope : { isNot: null },
          amount: { lte: 20000 },
        },
      });

      const lowBalanceCouriersCount = await fastify.prisma.balance.count({
        where: {
          courier: Object.keys(courierScope).length ? courierScope : { isNot: null },
          amount: { lte: 5000 },
        },
      });

      // 5. Control Room Mode stats
      const openStoresCount = await fastify.prisma.store.count({
        where: {
          ...storeScope,
          status: 'ACTIVE',
          isOpen: true,
        },
      });

      const onlineCouriersCount = await fastify.prisma.courier.count({
        where: {
          ...courierScope,
          status: 'ACTIVE',
          isOnline: true,
        },
      });

      const activeDeliveriesCount = await fastify.prisma.order.count({
        where: {
          ...scopeWhere,
          status: { in: ['WAITING_FOR_STORE', 'STORE_ACCEPTED', 'COURIER_ASSIGNED', 'IN_PROGRESS'] },
        },
      });

      // 6. Platform Baholari va Mijozlar Fikrlari
      const reviews = await fastify.prisma.orderReview.findMany({
        where: {
          order: orderWhere,
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          customer: {
            select: { firstName: true, lastName: true },
          },
          store: {
            select: { name: true },
          },
        },
      });

      const totalRatingSum = reviews.reduce((acc, r) => acc + r.rating, 0);
      const averageRating = reviews.length > 0 ? (totalRatingSum / reviews.length).toFixed(1) : '0.0';

      return reply.send({
        data: {
          /*
            Davr javobda QAYTARILADI, chunki panelda "hozirgi holat"
            kartalari va "davr bo'yicha" jadvallar yonma-yon turadi.
            Qaysi blok qaysi davrga tegishli ekani ekranda yozilmasa,
            admin ikkalasini bir xil deb o'qiydi.

            `orderCount` — davr ichidagi JAMI buyurtma (top ro'yxatlar
            faqat bajarilganlarni sanaydi, ya'ni ulardan umumiy hajmni
            bilib bo'lmaydi).
          */
          period: {
            from: from?.toISOString() ?? null,
            to: to?.toISOString() ?? null,
            orderCount: periodOrders.length,
          },
          hourlyOrders,
          topStores,
          topCouriers,
          topCustomers,
          reviewsOverview: {
            averageRating,
            totalCount: reviews.length,
            items: reviews.map((r) => ({
              id: r.id,
              rating: r.rating,
              comment: r.comment,
              createdAt: r.createdAt.toISOString(),
              customerName: [r.customer.firstName, r.customer.lastName].filter(Boolean).join(' ') || 'Mijoz',
              storeName: r.store.name,
            })),
          },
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
