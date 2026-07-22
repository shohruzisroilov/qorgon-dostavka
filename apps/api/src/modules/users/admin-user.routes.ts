import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Permission, listUserRolesQuerySchema } from '@qorgon/shared';
import { RoleName, UserRoleStatus } from '@qorgon/types';
import { Prisma } from '@prisma/client';
import { getAuth } from '../../plugins/auth.plugin';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import { paginated, toPrismaPagination } from '../../shared/utils/pagination';

const idParamSchema = z.object({ id: z.string().uuid() });

const toggleUserRoleSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

export async function adminUserRoutes(fastify: FastifyInstance): Promise<void> {
  // ── GET /admin/users — Neighborhood user roles list ────────────────
  fastify.get(
    '/admin/users',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.USER_READ_NEIGHBORHOOD),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const role = auth.activeRole.role;
      const neighborhoodId = auth.activeRole.neighborhoodId;

      if (!neighborhoodId && role !== RoleName.ADMIN) {
        throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Rolingiz mahallaga bog\'lanmagan');
      }

      const query = listUserRolesQuerySchema.parse(request.query);

      const where: Prisma.UserRoleWhereInput = {};

      const isSuperAdmin = role !== RoleName.ADMIN;

      // Qamrov: SUPER_ADMIN faqat o'z mahallasini ko'radi. Bu shart
      // filtrlardan OLDIN o'rnatiladi va ular uni bekor qila olmaydi.
      if (isSuperAdmin) {
        where.neighborhoodId = neighborhoodId;
      }

      // Rol filtri.
      //
      // SUPER_ADMIN o'zini va boshqa super/global adminlarni KO'RMAYDI —
      // "Foydalanuvchilar" ro'yxati faqat oddiy foydalanuvchilar uchun
      // (mijoz, do'kon egasi, kuryer). Bu yashirish tashqi `roleName`
      // filtridan ustun: super admin ataylab `roleName=SUPER_ADMIN` yuborsa
      // ham bo'sh natija qaytadi.
      if (isSuperAdmin) {
        const hidden: RoleName[] = [RoleName.SUPER_ADMIN, RoleName.ADMIN];
        if (query.roleName) {
          where.role = hidden.includes(query.roleName as RoleName)
            ? { name: { in: [] } }
            : { name: query.roleName };
        } else {
          where.role = { name: { notIn: hidden } };
        }
      } else if (query.roleName) {
        where.role = { name: query.roleName };
      }

      if (query.status) where.status = query.status;

      if (query.search) {
        where.user = {
          OR: [
            { firstName: { contains: query.search, mode: 'insensitive' } },
            { lastName: { contains: query.search, mode: 'insensitive' } },
            { telegramUsername: { contains: query.search, mode: 'insensitive' } },
          ],
        };
      }

      const { skip, take } = toPrismaPagination(query);

      const [userRoles, total] = await fastify.prisma.$transaction([
        fastify.prisma.userRole.findMany({
          where,
          skip,
          take,
          orderBy: { createdAt: 'desc' },
          include: {
            user: {
              select: { id: true, firstName: true, lastName: true, telegramUsername: true, username: true },
            },
            role: { select: { name: true } },
          },
        }),
        fastify.prisma.userRole.count({ where }),
      ]);

      return reply.send(
        paginated(
          userRoles.map((ur) => ({
            id: ur.id,
            userId: ur.userId,
            fullName: `${ur.user.firstName} ${ur.user.lastName ?? ''}`.trim(),
            telegramUsername: ur.user.telegramUsername,
            username: ur.user.username,
            roleName: ur.role.name,
            status: ur.status,
            neighborhoodId: ur.neighborhoodId,
            storeId: ur.storeId,
            courierId: ur.courierId,
          })),
          { page: query.page, limit: query.limit, total },
        ),
      );
    },
  );

  // ── POST /admin/users/roles/:id/status — Toggle status ─────────────
  fastify.post(
    '/admin/users/roles/:id/status',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.USER_BLOCK),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);
      const { status } = toggleUserRoleSchema.parse(request.body);

      const userRole = await fastify.prisma.userRole.findUnique({
        where: { id },
      });
      if (!userRole) throw AppError.notFound('User role topilmadi');

      if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
        if (userRole.neighborhoodId !== auth.activeRole.neighborhoodId) {
          throw AppError.forbidden(ErrorCode.OUT_OF_SCOPE, 'Faqat o\'z mahallangizdagi foydalanuvchini tahrirlashingiz mumkin');
        }
      }

      const updated = await fastify.prisma.userRole.update({
        where: { id },
        data: {
          status: status as UserRoleStatus,
          suspendedAt: status === 'SUSPENDED' ? new Date() : null,
        },
      });

      // Holat identity cache'dan o'qiladi — tozalamasak, blok/faollashtirish
      // TTL tugaguncha (5 daq) kuchga kirmaydi.
      await fastify.identityService.invalidate(userRole.userId);

      return reply.send({ data: updated });
    },
  );

  // ── POST /admin/users/roles/:id/revert-to-customer ──────────────────
  //
  // Kuryer/do'konchini CUSTOMER'ga qaytaradi. Rol biriktirmasi yangilanadi,
  // do'kon/kuryer sloti bo'shaydi (`storeId`/`courierId` → null), mahalla
  // SAQLANADI — odam o'sha mahallada oddiy mijoz bo'lib qoladi. Tarix
  // (buyurtma, balans) `User`da qoladi: o'chirishдан farqli, bu hech
  // narsani yo'qotmaydi. ADMIN/SUPER_ADMIN rolini bu yo'l bilan
  // pasaytirib bo'lmaydi.
  fastify.post(
    '/admin/users/roles/:id/revert-to-customer',
    {
      preHandler: [
        fastify.requireAuth,
        fastify.requirePermission(Permission.USER_REVERT_ROLE),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { id } = idParamSchema.parse(request.params);

      const userRole = await fastify.prisma.userRole.findUnique({
        where: { id },
        include: { role: true },
      });
      if (!userRole) throw AppError.notFound('User role topilmadi');

      const current = userRole.role.name;

      if (current === RoleName.CUSTOMER) {
        throw AppError.conflict('Bu foydalanuvchi allaqachon mijoz');
      }

      // Eng yuqori huquqli hisoblar bu yo'l bilan pasaytirilmasin.
      if (current === RoleName.ADMIN || current === RoleName.SUPER_ADMIN) {
        throw AppError.forbidden(
          ErrorCode.FORBIDDEN,
          'Administrator rolini bu yo\'l bilan o\'zgartirib bo\'lmaydi',
          `userRole=${id} rol=${current} revert urinishi (actor=${auth.userId})`,
        );
      }

      // SUPER_ADMIN faqat O'Z mahallasidagi foydalanuvchini qaytaradi.
      if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
        if (userRole.neighborhoodId !== auth.activeRole.neighborhoodId) {
          throw AppError.forbidden(
            ErrorCode.OUT_OF_SCOPE,
            'Faqat o\'z mahallangizdagi foydalanuvchini o\'zgartirishingiz mumkin',
          );
        }
      }

      const customerRole = await fastify.prisma.role.findUniqueOrThrow({
        where: { name: RoleName.CUSTOMER },
        select: { id: true },
      });

      await fastify.prisma.$transaction(async (tx) => {
        await tx.userRole.update({
          where: { id },
          data: {
            roleId: customerRole.id,
            // Slotni bo'shatamiz — admin do'kon/kuryerni boshqasiga qayta
            // taklif qila oladi. Mahalla saqlanadi.
            storeId: null,
            courierId: null,
            status: UserRoleStatus.ACTIVE,
            suspendedAt: null,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            action: 'ROLE_REVERTED_TO_CUSTOMER',
            entityType: 'UserRole',
            entityId: id,
            neighborhoodId: userRole.neighborhoodId,
            metadata: {
              fromRole: current,
              toRole: RoleName.CUSTOMER,
              storeId: userRole.storeId,
              courierId: userRole.courierId,
            },
          },
        });
      });

      // Rol identity cache'dan yuklanadi — tozalamasak, foydalanuvchi TTL
      // tugaguncha hali ham kuryer/do'kon interfeysini ko'rib turadi.
      await fastify.identityService.invalidate(userRole.userId);

      return reply.send({ data: { id, role: RoleName.CUSTOMER } });
    },
  );

  // ── DELETE /admin/users/:userId — foydalanuvchini butunlay o'chirish ─
  //
  // Faqat ADMIN (USER_DELETE global). O'chirish User yozuvini olib
  // tashlaydi; `UserRole` va `RefreshToken` cascade bilan ergashadi.
  // Buyurtma / audit / yaratilgan do'kon kabi tarixi bor foydalanuvchini
  // FK (Restrict) o'chirtirmaydi — bu holda tushunarli xato qaytaramiz.
  fastify.delete(
    '/admin/users/:userId',
    {
      preHandler: [
        fastify.requireAuth,
        // ADMIN — tizim bo'ylab, SUPER_ADMIN — o'z mahallasida (quyida
        // qamrov tekshiriladi).
        fastify.requireAnyPermission(Permission.USER_DELETE, Permission.USER_DELETE_NEIGHBORHOOD),
      ],
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { userId } = z.object({ userId: z.string().uuid() }).parse(request.params);
      const query = z.object({
        force: z
          .union([z.literal('true'), z.literal('false')])
          .transform((v) => v === 'true')
          .optional(),
      }).parse(request.query);

      // O'z hisobini o'chirib qo'ymasin.
      if (userId === auth.userId) {
        throw AppError.validation('O\'z hisobingizni o\'chira olmaysiz');
      }

      const target = await fastify.prisma.user.findUnique({
        where: { id: userId },
        include: { userRole: { include: { role: true } } },
      });
      if (!target) throw AppError.notFound('Foydalanuvchi topilmadi');

      // Administrator hisobini bu endpoint orqali o'chirib bo'lmaydi —
      // eng yuqori huquqli hisoblar tasodifan yo'q qilinmasin.
      if (target.userRole?.role.name === RoleName.ADMIN) {
        throw AppError.forbidden(
          ErrorCode.FORBIDDEN,
          'Administrator hisobini o\'chirib bo\'lmaydi',
          `user=${userId} ADMIN rolini o'chirishga urinish`,
        );
      }

      // SUPER_ADMIN qamrovi: faqat O'Z mahallasidagi oddiy foydalanuvchini
      // o'chira oladi. Boshqa super adminni yoki begona mahalladagi
      // foydalanuvchini o'chira olmaydi. 404 — mavjudligini ham
      // oshkor qilmaymiz (IDOR himoyasi bilan bir xil mantiq).
      if (auth.activeRole.role === RoleName.SUPER_ADMIN) {
        const targetRole = target.userRole?.role.name;
        if (targetRole === RoleName.SUPER_ADMIN) {
          throw AppError.forbidden(
            ErrorCode.FORBIDDEN,
            'Super admin hisobini o\'chirib bo\'lmaydi',
          );
        }
        if (target.userRole?.neighborhoodId !== auth.activeRole.neighborhoodId) {
          throw AppError.notFound('Foydalanuvchi topilmadi');
        }
      }

      if (query.force) {
        await fastify.prisma.$transaction(async (tx) => {
          // 1. Reassign storesCreated
          await tx.store.updateMany({
            where: { createdByAdminId: userId },
            data: { createdByAdminId: auth.userId },
          });

          // 2. Reassign couriersCreated
          await tx.courier.updateMany({
            where: { createdByAdminId: userId },
            data: { createdByAdminId: auth.userId },
          });

          // 3. Reassign inviteCodesCreated
          await tx.inviteCode.updateMany({
            where: { createdByAdminId: userId },
            data: { createdByAdminId: auth.userId },
          });

          // 4. Delete audit logs
          await tx.auditLog.deleteMany({
            where: { actorUserId: userId },
          });

          // 5. Delete orders as customer
          await tx.order.deleteMany({
            where: { customerId: userId },
          });

          // 6. Finally delete the user
          await tx.user.delete({ where: { id: userId } });
        });
      } else {
        try {
          await fastify.prisma.user.delete({ where: { id: userId } });
        } catch (error) {
          // FK Restrict: foydalanuvchida buyurtma, audit yozuvi yoki
          // yaratgan do'kon/kuryer bor — uni o'chirib bo'lmaydi.
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2003'
          ) {
            throw AppError.conflict(
              'Bu foydalanuvchida buyurtmalar yoki tarix bor — o\'chirib bo\'lmaydi. Buning o\'rniga bloklang.',
            );
          }
          throw error;
        }
      }

      return reply.send({ data: { id: userId } });
    },
  );
}
