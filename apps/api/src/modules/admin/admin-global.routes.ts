import { Prisma } from '@prisma/client';
import {
  listAllUsersQuerySchema,
  listNeighborhoodsQuerySchema,
  newPasswordSchema,
  phoneNumberSchema
} from '@qorgon/shared';
import { RoleName } from '@qorgon/types';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getAuth } from '../../plugins/auth.plugin';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { paginated, toPrismaPagination } from '../../shared/utils/pagination';

const idParamSchema = z.object({ id: z.string().uuid() });

const createNeighborhoodSchema = z.object({
  name: z.string().min(2).max(100),
  region: z.string().max(100).optional(),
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
    // Erkin matn EMAS: super admin raqami ham `claimByPhone` orqali
    // rol biriktirishda ishlatiladi, ya'ni bazadagi shakl bir xil
    // bo'lishi shart.
    phoneNumber: phoneNumberSchema.optional(),
  }),
]);

const resetPasswordSchema = z.object({ password: newPasswordSchema });

/**
 * Mavjud SUPER_ADMIN'ni tahrirlash.
 *
 * Barcha maydonlar ixtiyoriy — forma faqat o'zgarganini yuborishi
 * mumkin. `password` berilmasa, parol TEGILMAYDI: tahrirlash oynasida
 * bo'sh qoldirilgan parol maydoni "parolni tozalash" degani emas.
 */
const updateSuperAdminSchema = z.object({
  firstName: z.string().trim().min(1, 'Ismni kiriting').max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Login kamida 3 belgi')
    .max(64)
    .regex(/^[a-z0-9._-]+$/, 'Login faqat harf, raqam, nuqta, tire va _ dan iborat')
    .optional(),
  phoneNumber: phoneNumberSchema.optional(),
  neighborhoodId: z.string().uuid().optional(),
  password: newPasswordSchema.optional(),
});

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
        },
      });
      return reply.send({ data: updated });
    },
  );

  fastify.delete(
    '/admin/neighborhoods/:id',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      // `?force=true` — admin ogohlantirishni tasdiqladi: mahalla bilan
      // birga BARCHA bog'liq ma'lumot (do'kon, kuryer, buyurtma, balans
      // tarixi) ham o'chiriladi. Do'kon/kuryer/foydalanuvchi o'chirish
      // bilan bir xil "force" uslubi.
      const { force } = z
        .object({
          force: z
            .union([z.literal('true'), z.literal('false')])
            .transform((v) => v === 'true')
            .optional(),
        })
        .parse(request.query);

      const exists = await fastify.prisma.neighborhood.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) throw AppError.notFound('Mahalla topilmadi');

      /*
        Mahallaga bog'langan HAMMA narsa tekshiriladi.

        `Store`, `Courier`, `Order` va `UserRole` ham `onDelete: Restrict`
        bilan bog'langan (qarang: schema.prisma) — ya'ni do'koni bor,
        lekin foydalanuvchisi yo'q mahallani oddiy o'chirishga urinilganda
        Prisma foreign key xatosi bilan yiqilardi.

        `SystemSettings` ataylab sanalmaydi: u `onDelete: Cascade`,
        ya'ni mahalla bilan birga o'zi ham o'chadi.
      */
      const [userRoles, stores, couriers, orders] = await Promise.all([
        fastify.prisma.userRole.count({ where: { neighborhoodId: id } }),
        fastify.prisma.store.count({ where: { neighborhoodId: id } }),
        fastify.prisma.courier.count({ where: { neighborhoodId: id } }),
        fastify.prisma.order.count({ where: { neighborhoodId: id } }),
      ]);

      const blockers = [
        { count: userRoles, label: 'foydalanuvchi' },
        { count: stores, label: "do'kon" },
        { count: couriers, label: 'kuryer' },
        { count: orders, label: 'buyurtma' },
      ].filter((b) => b.count > 0);

      // Bo'sh mahalla — to'g'ridan-to'g'ri o'chadi (force shart emas).
      if (blockers.length === 0) {
        await fastify.prisma.neighborhood.delete({ where: { id } });
        return reply.code(204).send();
      }

      // Bog'langan ma'lumot bor, lekin admin hali tasdiqlagan emas —
      // nimaga bog'langani ANIQ aytilib, 409 qaytariladi. Frontend shu
      // xabarni ko'rsatib, "majburan o'chirish" tasdiqini so'raydi.
      if (!force) {
        const detail = blockers.map((b) => `${b.count} ta ${b.label}`).join(', ');
        return reply.code(409).send({
          message:
            `Bu mahallani o'chirib bo'lmaydi — unga ${detail} bog'langan. ` +
            "Buning o'rniga mahallani bloklang yoki hammasini majburan o'chiring.",
        });
      }

      /*
        ── MAJBURAN (force) O'CHIRISH ──────────────────────────────────

        Kaskad TARTIBI muhim: `onDelete: Restrict` bog'lanishlar qo'lda,
        to'g'ri ketma-ketlikda o'chirilishi shart. `Cascade`/`SetNull`
        bo'lganlar (OrderStatusHistory, InviteCode, SystemSettings, va
        boshqa balans tranzaksiyalarining `relatedOrderId`si) DB darajasida
        O'ZI ergashadi — ularni bu yerda sanash shart emas.

        Tartib (har biri o'zidan keyingisini bloklaydi):
          BalanceTransaction → Balance → Order → UserRole
          → Store → Courier → Neighborhood
      */
      const [storeRows, courierRows] = await Promise.all([
        fastify.prisma.store.findMany({ where: { neighborhoodId: id }, select: { id: true } }),
        fastify.prisma.courier.findMany({ where: { neighborhoodId: id }, select: { id: true } }),
      ]);
      const storeIds = storeRows.map((s) => s.id);
      const courierIds = courierRows.map((c) => c.id);

      // Do'kon/kuryer bo'lmasa balans ham bo'lmaydi — so'rovni umuman
      // yubormaymiz (bo'sh `OR` noaniqligidan qochamiz).
      const balanceOr = [
        storeIds.length ? { storeId: { in: storeIds } } : undefined,
        courierIds.length ? { courierId: { in: courierIds } } : undefined,
      ].filter(Boolean) as Prisma.BalanceWhereInput[];

      const balanceRows = balanceOr.length
        ? await fastify.prisma.balance.findMany({
            where: { OR: balanceOr },
            select: { id: true },
          })
        : [];
      const balanceIds = balanceRows.map((b) => b.id);

      await fastify.prisma.$transaction(async (tx) => {
        // 1) Balans tranzaksiyalari (Balance'ni Restrict qiladi).
        if (balanceIds.length) {
          await tx.balanceTransaction.deleteMany({ where: { balanceId: { in: balanceIds } } });
        }
        // 2) Balanslar (Store/Courier'ni Restrict qiladi).
        if (balanceIds.length) {
          await tx.balance.deleteMany({ where: { id: { in: balanceIds } } });
        }
        // 3) Buyurtmalar (Store'ni va Neighborhood'ni Restrict qiladi).
        //    `neighborhoodId` odatda do'kon mahallasiga teng, lekin
        //    `storeId` bo'yicha ham qamraymiz — do'kon o'chishidan oldin
        //    unga bog'liq har qanday buyurtma ketishi kafolatlansin.
        await tx.order.deleteMany({
          where: {
            OR: [
              { neighborhoodId: id },
              storeIds.length ? { storeId: { in: storeIds } } : undefined,
            ].filter(Boolean) as any,
          },
        });
        // 4) Rol biriktirmalari (Neighborhood'ni Restrict qiladi).
        //    Foydalanuvchi (User) yozuvining O'ZI qolaveradi — faqat shu
        //    mahalladagi roli olib tashlanadi.
        await tx.userRole.deleteMany({ where: { neighborhoodId: id } });
        // 5) Do'konlar (InviteCode'lar Cascade bilan ergashadi).
        await tx.store.deleteMany({ where: { neighborhoodId: id } });
        // 6) Kuryerlar (InviteCode'lar Cascade bilan ergashadi).
        await tx.courier.deleteMany({ where: { neighborhoodId: id } });
        // 7) Mahallaning o'zi (SystemSettings Cascade bilan ergashadi).
        await tx.neighborhood.delete({ where: { id } });
      });

      return reply.code(204).send();
    },
  );

  // ── MAHALLANI BLOKLASH / BLOKDAN CHIQARISH ─────────────────────────
  //
  // `isActive=false` — mahalla vaqtincha o'chiriladi: onboarding'da
  // mijozlarga KO'RINMAYDI (mini-app `/neighborhoods?isActive=true`
  // so'raydi) va unga yangi mijoz bog'lana olmaydi (`assertActive`).
  // Ma'lumot (do'kon, kuryer, buyurtma) saqlanadi — o'chirishdan farqli
  // o'laroq, blok qaytariladigan amal.
  fastify.post(
    '/admin/neighborhoods/:id/active',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const { isActive } = z.object({ isActive: z.boolean() }).parse(request.body);

      const exists = await fastify.prisma.neighborhood.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) throw AppError.notFound('Mahalla topilmadi');

      const updated = await fastify.prisma.neighborhood.update({
        where: { id },
        data: { isActive },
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

      // BITTA MAHALLA — BITTA SUPER ADMIN.
      //
      // Mahallaga allaqachon super admin biriktirilgan bo'lsa, yangisi
      // qo'shilmaydi. Tekshiruv foydalanuvchi YARATILISHIDAN oldin turadi:
      // aks holda "new" rejimida hisob yaratilib, keyin rad etilsa,
      // ishlatilmaydigan orphan User qolib ketardi. Almashtirish uchun
      // avval mavjud super adminni olib tashlash kerak (DELETE).
      const neighborhoodHasSuperAdmin = await fastify.prisma.userRole.findFirst({
        where: { roleId: role.id, neighborhoodId },
        select: { id: true },
      });
      if (neighborhoodHasSuperAdmin) {
        throw AppError.validation(
          'Bu mahallaga allaqachon super admin biriktirilgan. Bitta mahallaga faqat bitta super admin qo\'yiladi — avval mavjudini olib tashlang.',
        );
      }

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

  /**
   * SUPER_ADMIN'ni tahrirlash.
   *
   * `:id` — `UserRole.id` (o'chirish endpoint'i bilan bir xil), chunki
   * jadvaldagi qator aynan rol biriktirmasi.
   *
   * Ikki jadvalga yoziladi: ism/login/parol `User` ga, mahalla esa
   * `UserRole` ga — mahalla rolning xususiyati, odamning emas.
   */
  fastify.patch(
    '/admin/super-admins/:id',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const body = updateSuperAdminSchema.parse(request.body);

      const userRole = await fastify.prisma.userRole.findUnique({
        where: { id },
        select: { id: true, userId: true, role: { select: { name: true } } },
      });

      if (!userRole) throw AppError.notFound('Biriktirma topilmadi');

      // Bu endpoint faqat super adminlar uchun. Busiz global ADMIN'ning
      // o'z yozuvini shu yerdan tahrirlab, tasodifan mahallaga
      // bog'lab qo'yish mumkin edi.
      if (userRole.role.name !== RoleName.SUPER_ADMIN) {
        throw AppError.validation('Bu biriktirma Super Admin emas');
      }

      if (body.neighborhoodId) {
        const neighborhood = await fastify.prisma.neighborhood.findUnique({
          where: { id: body.neighborhoodId },
          select: { id: true },
        });
        if (!neighborhood) throw AppError.notFound('Mahalla topilmadi');

        // BITTA MAHALLA — BITTA SUPER ADMIN. Mahallani o'zgartirishda ham
        // amal qiladi: nishon mahallada BOSHQA super admin bo'lsa (shu
        // biriktirmaning o'zidan tashqari), ko'chirishga yo'l qo'yilmaydi.
        const otherSuperAdmin = await fastify.prisma.userRole.findFirst({
          where: {
            neighborhoodId: body.neighborhoodId,
            role: { name: RoleName.SUPER_ADMIN },
            id: { not: id },
          },
          select: { id: true },
        });
        if (otherSuperAdmin) {
          throw AppError.validation(
            'Bu mahallaga allaqachon super admin biriktirilgan. Bitta mahallaga faqat bitta super admin qo\'yiladi.',
          );
        }
      }

      if (body.username) {
        // Login band emasligini oldindan tekshiramiz — P2002 o'rniga
        // tushunarli xabar chiqsin. O'z loginini qoldirish mumkin.
        const taken = await fastify.prisma.user.findUnique({
          where: { username: body.username },
          select: { id: true },
        });
        if (taken && taken.id !== userRole.userId) {
          throw AppError.validation('Bu login allaqachon band');
        }
      }

      const userData: Prisma.UserUpdateInput = {};
      if (body.firstName !== undefined) userData.firstName = body.firstName;
      if (body.lastName !== undefined) userData.lastName = body.lastName || null;
      if (body.username !== undefined) userData.username = body.username;
      if (body.phoneNumber !== undefined) userData.phoneNumber = body.phoneNumber || null;

      if (body.password) {
        userData.passwordHash = await fastify.passwordService.hash(body.password);
        // Parol almashgach barcha eski sessiyalar kuchsizlanadi —
        // `/admin/users/:id/password` bilan bir xil xatti-harakat.
        userData.tokenVersion = { increment: 1 };
      }

      await fastify.prisma.$transaction(async (tx) => {
        if (Object.keys(userData).length > 0) {
          await tx.user.update({ where: { id: userRole.userId }, data: userData });
        }

        if (body.neighborhoodId) {
          await tx.userRole.update({
            where: { id },
            data: { neighborhoodId: body.neighborhoodId },
          });
        }
      });

      // MAJBURIY: mahalla yoki parol o'zgargan bo'lsa, cache'dagi eski
      // kontekst super admin'ni TTL tugaguncha (5 daq) eski mahallada
      // ishlashda davom ettirardi — ya'ni scope izolyatsiyasi buzilardi.
      await fastify.identityService.invalidate(userRole.userId);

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

      // Rol filtri — berilsa, sahifalash ham AYNAN shu rolga ega
      // foydalanuvchilar bo'yicha hisoblanadi (yagona `userRole` orqali).
      if (query.role) {
        where.userRole = { role: { name: query.role } };
      }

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
            userRole: {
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
            username: u.username,
            telegramUsername: u.telegramUsername,
            phoneNumber: u.phoneNumber,
            isBlocked: u.isBlocked,
            createdAt: u.createdAt.toISOString(),
            // Yagona rol. `null` bo'lishi mumkin — masalan admin rolni
            // o'chirgan, lekin foydalanuvchi yozuvi qolgan holatda.
            role: u.userRole
              ? {
                  id: u.userRole.id,
                  roleName: u.userRole.role.name,
                  // Tahrirlash oynasida mahallani oldindan tanlash uchun
                  // ID kerak — nom yetarli emas.
                  neighborhoodId: u.userRole.neighborhoodId,
                  neighborhoodName: u.userRole.neighborhood?.name ?? null,
                  status: u.userRole.status,
                }
              : null,
          })),
          { page: query.page, limit: query.limit, total },
        ),
      );
    },
  );

  // ── GLOBAL & DETAILED STATISTICS ───────────────────────────────────

  fastify.get(
    '/admin/stats',
    { preHandler: [fastify.requireAuth, fastify.requireRole(RoleName.ADMIN, RoleName.SUPER_ADMIN)] },
    async (request, reply) => {
      const query = statsQuerySchema.parse(request.query);
      const auth = getAuth(request);
      const isSuperAdmin = auth.activeRole.role === RoleName.SUPER_ADMIN;

      const { startDate, endDate } = query;
      let { neighborhoodId, storeId, courierId } = query;

      // SUPER_ADMIN faqat O'Z mahallasini ko'radi. Tashqaridan kelgan
      // neighborhoodId/storeId/courierId filtrlari ATAYLAB e'tiborsiz
      // qoldiriladi — aks holda so'rovga boshqa mahalla ID'sini qo'yib,
      // begona statistikani ko'rish mumkin bo'lardi. Global ADMIN esa
      // filtrlarni to'liq ishlatadi.
      if (isSuperAdmin) {
        if (!auth.activeRole.neighborhoodId) {
          throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Sizga mahalla biriktirilmagan');
        }
        neighborhoodId = auth.activeRole.neighborhoodId;
        storeId = undefined;
        courierId = undefined;
      }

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

      // Balanslar ham mahalla bo'yicha cheklanadi: `neighborhoodId`
      // berilganda (super admin uchun har doim) faqat o'sha mahalladagi
      // do'kon/kuryer balanslari yig'iladi. Filtrsiz — tizim bo'ylab.
      const storeBalances = await fastify.prisma.balance.aggregate({
        where: neighborhoodId ? { store: { neighborhoodId } } : { storeId: { not: null } },
        _sum: { amount: true },
      });
      const courierBalances = await fastify.prisma.balance.aggregate({
        where: neighborhoodId ? { courier: { neighborhoodId } } : { courierId: { not: null } },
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

  // ── USER BLOCK/UNBLOCK ─────────────────────────────────────────────
  fastify.post(
    '/admin/users/:id/block',
    { preHandler: [fastify.requireAuth, requireGlobalAdmin] },
    async (request, reply) => {
      const { id } = idParamSchema.parse(request.params);
      const { isBlocked } = z.object({ isBlocked: z.boolean() }).parse(request.body);

      const user = await fastify.prisma.user.findUnique({
        where: { id },
        select: { id: true, userRole: { include: { role: true } } },
      });

      if (!user) throw AppError.notFound('Foydalanuvchi topilmadi');

      if (user.userRole?.role.name === RoleName.ADMIN) {
        throw AppError.forbidden(ErrorCode.FORBIDDEN, 'Bosh administratorni bloklash taqiqlanadi');
      }

      const updated = await fastify.prisma.user.update({
        where: { id },
        data: { isBlocked, tokenVersion: { increment: 1 } },
      });

      await fastify.identityService.invalidate(id);

      return reply.send({ data: updated });
    },
  );
}
