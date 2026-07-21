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

      // Qamrov: SUPER_ADMIN faqat o'z mahallasini ko'radi. Bu shart
      // filtrlardan OLDIN o'rnatiladi va ular uni bekor qila olmaydi.
      if (role !== RoleName.ADMIN) {
        where.neighborhoodId = neighborhoodId;
      }

      if (query.roleName) where.role = { name: query.roleName };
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

      return reply.send({ data: updated });
    },
  );
}
