import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { RoleName } from '@qorgon/types';
import { getAuth } from '../../plugins/auth.plugin';
import {
  computeCustomerLoyalty,
  computeDaily,
  computeFunnel,
  computeLosses,
  computeMoney,
  computeStoreReliability,
  computeTiming,
  normalizeCancelNote,
  type InsightOrder,
} from './insights.calc';

/**
 * Chuqur tahlil — `/admin/analytics` dan KEYINGI qatlam.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida endpoint
 *
 *  `/admin/analytics` panel ochilishi bilan yuklanadi va u yerdagi
 *  raqamlar tezkor bo'lishi kerak (ochiq do'kon, onlayn kuryer).
 *  Bu yerdagi hisoblar esa og'irroq: butun davr buyurtmalari, izohlar
 *  tarixi, foydalanuvchi kesimlari. Ularni bitta so'rovga qo'shsak,
 *  har panel ochilishida hammasi hisoblanardi.
 *
 *  Alohida bo'lgani uchun UI uni FAQAT "Tahlil" tabi ochilganda
 *  so'raydi.
 * ══════════════════════════════════════════════════════════════════════
 */
const insightsQuerySchema = z.object({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  neighborhoodId: z.string().uuid().optional(),
  storeId: z.string().uuid().optional(),
  courierId: z.string().uuid().optional(),
});

/**
 * Bir so'rovda o'qiladigan buyurtmalar chegarasi.
 *
 * Hisoblar xotirada bajariladi (izohi `insights.calc.ts` da), shuning
 * uchun cheksiz o'qish mumkin emas. Chegaraga yetilsa javobda
 * `truncated: true` qaytadi va panel buni ochiq aytadi — jimgina
 * noto'g'ri raqam ko'rsatgandan ko'ra.
 */
const MAX_ORDERS = 20000;

/** Balans "past" hisoblanadigan chegaralar — `/admin/analytics` bilan bir xil. */
const LOW_STORE_BALANCE = 20000;
const LOW_COURIER_BALANCE = 5000;

export async function adminInsightsRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get(
    '/admin/insights',
    { preHandler: [fastify.requireAuth, fastify.requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)] },
    async (request, reply) => {
      const auth = getAuth(request);
      const isSuperAdmin = auth.activeRole.role === RoleName.SUPER_ADMIN;
      const query = insightsQuerySchema.parse(request.query);

      // Mahalla qamrovi ROLDAN keladi — super admin o'z mahallasiga
      // qulflangan (`admin-analytics.routes.ts` dagi bilan bir xil qoida).
      const neighborhoodId = isSuperAdmin
        ? auth.activeRole.neighborhoodId ?? undefined
        : query.neighborhoodId;

      const from = query.startDate ? new Date(query.startDate) : undefined;
      const to = query.endDate ? new Date(query.endDate) : undefined;

      const orderWhere = {
        ...(neighborhoodId ? { neighborhoodId } : {}),
        ...(query.storeId ? { storeId: query.storeId } : {}),
        ...(query.courierId ? { courierId: query.courierId } : {}),
        ...(from || to
          ? {
              createdAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      };

      // ── Buyurtmalar: bitta o'qish, ko'p ko'rsatkich ─────────────────
      //
      // Vaqt ko'rsatkichlari, voronka, yo'qotishlar, kunlik trend,
      // pul va sadoqat — hammasi AYNAN shu massivdan hisoblanadi.
      // Har biri uchun alohida agregat so'rov yuborsak, bazaga
      // o'nlab marta borish kerak bo'lardi.
      const rows = await fastify.prisma.order.findMany({
        where: orderWhere,
        select: {
          storeId: true,
          courierId: true,
          customerId: true,
          status: true,
          createdAt: true,
          confirmedAt: true,
          pickedUpAt: true,
          deliveredAt: true,
          completedAt: true,
          courierSearchFailedAt: true,
          totalAmount: true,
          subtotalAmount: true,
          deliveryFee: true,
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_ORDERS + 1,
      });

      const truncated = rows.length > MAX_ORDERS;
      const orders: InsightOrder[] = rows.slice(0, MAX_ORDERS).map((row) => ({
        storeId: row.storeId,
        courierId: row.courierId,
        customerId: row.customerId,
        status: row.status,
        createdAt: row.createdAt,
        confirmedAt: row.confirmedAt,
        pickedUpAt: row.pickedUpAt,
        deliveredAt: row.deliveredAt,
        completedAt: row.completedAt,
        courierSearchFailedAt: row.courierSearchFailedAt,
        totalAmount: Number(row.totalAmount),
        subtotalAmount: Number(row.subtotalAmount),
        deliveryFee: Number(row.deliveryFee),
      }));

      // Do'kon nomlari — ishonchlilik jadvali uchun.
      const storeIds = [...new Set(orders.map((o) => o.storeId))];
      const storeRows = await fastify.prisma.store.findMany({
        where: { id: { in: storeIds } },
        select: { id: true, name: true, category: true },
      });
      const storeNames = new Map(storeRows.map((s) => [s.id, s.name]));
      const storeCategories = new Map(storeRows.map((s) => [s.id, s.category]));

      // ── Kategoriya kesimi ──────────────────────────────────────────
      const categoryCounts = new Map<string, number>();
      for (const order of orders) {
        const category = storeCategories.get(order.storeId) || 'Kategoriyasiz';
        categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
      }
      const categories = [...categoryCounts.entries()]
        .map(([category, orderCount]) => ({ category, orderCount }))
        .sort((a, b) => b.orderCount - a.orderCount);

      // ── Bekor qilish sabablari ─────────────────────────────────────
      //
      // Izohlar `OrderStatusHistory` da — buyurtma jadvalida yo'q,
      // shuning uchun alohida so'rov.
      const cancelHistory = await fastify.prisma.orderStatusHistory.findMany({
        where: {
          toStatus: 'CANCELLED',
          order: orderWhere,
        },
        select: { note: true },
        take: MAX_ORDERS,
      });

      const reasonCounts = new Map<string, number>();
      for (const entry of cancelHistory) {
        const reason = normalizeCancelNote(entry.note);
        reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
      }
      const cancelReasons = [...reasonCounts.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      // ── Past balansli do'kon va kuryerlar — RO'YXAT ────────────────
      //
      // `/admin/analytics` faqat SONINI beradi ("2 ta do'kon"), lekin
      // admin uchun asosiy savol "qaysi biri" — usiz ogohlantirish
      // bilan hech narsa qilib bo'lmasdi.
      const lowStoreBalances = await fastify.prisma.balance.findMany({
        where: {
          store: neighborhoodId ? { neighborhoodId } : { isNot: null },
          amount: { lte: LOW_STORE_BALANCE },
        },
        select: { amount: true, store: { select: { id: true, name: true } } },
        orderBy: { amount: 'asc' },
        take: 20,
      });

      const lowCourierBalances = await fastify.prisma.balance.findMany({
        where: {
          courier: neighborhoodId ? { neighborhoodId } : { isNot: null },
          amount: { lte: LOW_COURIER_BALANCE },
        },
        select: { amount: true, courier: { select: { id: true, fullName: true } } },
        orderBy: { amount: 'asc' },
        take: 20,
      });

      // ── Mahallalar kesimi (faqat global ADMIN) ─────────────────────
      //
      // Super admin uchun ma'nosiz: u bitta mahallada ishlaydi va
      // taqqoslash uchun ikkinchisi yo'q.
      const neighborhoodBreakdown = isSuperAdmin
        ? []
        : await (async () => {
            const grouped = await fastify.prisma.order.groupBy({
              by: ['neighborhoodId'],
              where: orderWhere,
              _count: { _all: true },
            });

            const names = await fastify.prisma.neighborhood.findMany({
              where: { id: { in: grouped.map((g) => g.neighborhoodId) } },
              select: { id: true, name: true },
            });
            const nameMap = new Map(names.map((n) => [n.id, n.name]));

            return grouped
              .map((g) => ({
                id: g.neighborhoodId,
                name: nameMap.get(g.neighborhoodId) ?? "Noma'lum mahalla",
                orderCount: g._count._all,
              }))
              .sort((a, b) => b.orderCount - a.orderCount);
          })();

      // ── Foydalanuvchilar ───────────────────────────────────────────
      //
      // Mahalla qamrovi `UserRole.neighborhoodId` orqali: `User` da
      // mahalla maydoni yo'q, odam rol orqali mahallaga bog'lanadi.
      const userWhere = neighborhoodId ? { userRole: { neighborhoodId } } : {};

      const [
        totalUsers,
        blockedByAdmin,
        botBlocked,
        withTelegram,
        withApp,
        newUsersInPeriod,
        roleGroups,
      ] = await Promise.all([
        fastify.prisma.user.count({ where: userWhere }),
        fastify.prisma.user.count({ where: { ...userWhere, isBlocked: true } }),
        /*
          "Botni bloklaganlar" — Telegram xabar yuborishni rad etgan
          hisoblar. Buni `expo-push`/bot xizmati `telegramUnreachableAt`
          ga yozib boradi, lekin bu raqam hech qayerda ko'rinmasdi.

          Amaliy ma'nosi katta: ommaviy xabar shuncha odamga YETIB
          BORMAYDI va "3000 kishiga yubordim" degan hisobot yolg'on
          bo'lib chiqadi.
        */
        fastify.prisma.user.count({
          where: { ...userWhere, telegramUnreachableAt: { not: null } },
        }),
        fastify.prisma.user.count({ where: { ...userWhere, telegramId: { not: null } } }),
        fastify.prisma.user.count({ where: { ...userWhere, expoPushToken: { not: null } } }),
        from || to
          ? fastify.prisma.user.count({
              where: {
                ...userWhere,
                createdAt: {
                  ...(from ? { gte: from } : {}),
                  ...(to ? { lte: to } : {}),
                },
              },
            })
          : Promise.resolve(0),
        fastify.prisma.userRole.groupBy({
          by: ['roleId'],
          where: neighborhoodId ? { neighborhoodId } : {},
          _count: { _all: true },
        }),
      ]);

      const roles = await fastify.prisma.role.findMany({ select: { id: true, name: true } });
      const roleNameById = new Map(roles.map((r) => [r.id, r.name]));

      const usersByRole = roleGroups
        .map((g) => ({
          role: roleNameById.get(g.roleId) ?? 'UNKNOWN',
          count: g._count._all,
        }))
        .sort((a, b) => b.count - a.count);

      return reply.send({
        data: {
          period: {
            from: from?.toISOString() ?? null,
            to: to?.toISOString() ?? null,
            orderCount: orders.length,
            /** `true` — chegaraga yetildi, raqamlar TO'LIQ EMAS. */
            truncated,
          },
          timing: computeTiming(orders),
          storeReliability: computeStoreReliability(orders, storeNames).slice(0, 20),
          funnel: computeFunnel(orders),
          losses: computeLosses(orders),
          daily: computeDaily(orders, from, to),
          money: computeMoney(orders),
          loyalty: computeCustomerLoyalty(orders),
          cancelReasons,
          categories,
          neighborhoods: neighborhoodBreakdown,
          lowBalances: {
            storeThreshold: LOW_STORE_BALANCE,
            courierThreshold: LOW_COURIER_BALANCE,
            stores: lowStoreBalances
              .filter((b) => b.store)
              .map((b) => ({
                id: b.store!.id,
                name: b.store!.name,
                balance: Number(b.amount),
              })),
            couriers: lowCourierBalances
              .filter((b) => b.courier)
              .map((b) => ({
                id: b.courier!.id,
                fullName: b.courier!.fullName,
                balance: Number(b.amount),
              })),
          },
          users: {
            total: totalUsers,
            blockedByAdmin,
            botBlocked,
            withTelegram,
            withApp,
            newInPeriod: newUsersInPeriod,
            byRole: usersByRole,
          },
        },
      });
    },
  );
}
