import fp from 'fastify-plugin';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { AuthContext } from '@qorgon/types';
import { getPermissionsForRole, type Permission } from '@qorgon/shared';
import { RoleName } from '@qorgon/types';
import { AppError, ErrorCode } from '../shared/errors/app-error';
import { resolveActiveRole } from '../modules/auth/active-role.resolver';

declare module 'fastify' {
  interface FastifyRequest {
    /**
     * `requireAuth` ishlaganidan KEYIN mavjud bo'ladi.
     * Undan oldin murojaat qilish — dasturchi xatosi (getAuth() buni ushlaydi).
     */
    auth?: AuthContext;
  }

  interface FastifyInstance {
    requireAuth: preHandlerHookHandler;
    requireRole(...roles: RoleName[]): preHandlerHookHandler;
    requirePermission(...permissions: Permission[]): preHandlerHookHandler;
    requireAnyPermission(...permissions: Permission[]): preHandlerHookHandler;
  }
}

/**
 * `request.auth`ni tip-xavfsiz olish.
 *
 * Handler ichida `request.auth!` yozish o'rniga shuni ishlating: agar route'ga
 * `requireAuth` ulanmagan bo'lsa, bu 500 beradi (jimgina `undefined` bilan
 * davom etib, avtorizatsiyani chetlab o'tish o'rniga).
 */
export function getAuth(request: FastifyRequest): AuthContext {
  if (!request.auth) {
    throw new AppError({
      statusCode: 500,
      code: ErrorCode.INTERNAL_ERROR,
      message: 'Ichki xato',
      internalDetail:
        'getAuth() chaqirildi, lekin request.auth bo\'sh — route\'ga requireAuth ulanmagan',
    });
  }
  return request.auth;
}

function extractBearerToken(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (!header) {
    throw AppError.unauthenticated(ErrorCode.UNAUTHENTICATED, 'Authorization header yo\'q');
  }

  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    throw AppError.unauthenticated(
      ErrorCode.UNAUTHENTICATED,
      'Authorization header formati "Bearer <token>" bo\'lishi kerak',
    );
  }

  return token;
}

async function authPlugin(fastify: FastifyInstance): Promise<void> {
  // ─────────────────────────────────────────────────────────────────
  // [1] requireAuth — autentifikatsiya + kontekst qurish
  // ─────────────────────────────────────────────────────────────────
  const requireAuth: preHandlerHookHandler = async (request) => {
    const token = extractBearerToken(request);
    const payload = await fastify.tokenService.verifyAccessToken(token);
    const identity = await fastify.identityService.loadIdentity(payload.sub);

    // Bloklangan foydalanuvchi — token yaroqli bo'lsa ham o'tkazilmaydi.
    if (identity.isBlocked) {
      throw AppError.forbidden(
        ErrorCode.USER_BLOCKED,
        'Hisobingiz bloklangan',
        `user=${identity.userId} bloklangan, lekin yaroqli token bilan keldi`,
      );
    }

    // tokenVersion mos kelmasa — bu token "barcha sessiyalarni yopish"dan
    // oldin chiqarilgan. Muddati tugamagan bo'lsa ham qabul qilinmaydi.
    if (payload.ver !== identity.tokenVersion) {
      throw AppError.unauthenticated(
        ErrorCode.SESSION_REVOKED,
        `tokenVersion mos emas: token=${payload.ver}, user=${identity.tokenVersion}`,
      );
    }

    const requestedRole = request.headers['x-active-role'];
    const activeRole = resolveActiveRole(
      identity,
      typeof requestedRole === 'string' ? requestedRole : undefined,
    );

    request.auth = {
      userId: identity.userId,
      telegramId: identity.telegramId,
      isBlocked: identity.isBlocked,
      tokenVersion: identity.tokenVersion,
      roles: identity.roles,
      activeRole,
      // Ruxsatlar HAR SO'ROVDA faol roldan qayta hisoblanadi — client
      // yuborgan yoki tokenda saqlangan qiymatdan emas.
      permissions: getPermissionsForRole(activeRole.role) as ReadonlySet<string>,
      sessionId: payload.sid,
    };
  };

  // ─────────────────────────────────────────────────────────────────
  // [2] requireRole — rol bo'yicha cheklov
  // ─────────────────────────────────────────────────────────────────
  const requireRole = (...roles: RoleName[]): preHandlerHookHandler => {
    const allowed = new Set(roles);

    return async (request) => {
      const auth = getAuth(request);

      if (!allowed.has(auth.activeRole.role)) {
        throw AppError.forbidden(
          ErrorCode.FORBIDDEN,
          'Bu amal uchun boshqa rol talab qilinadi',
          `user=${auth.userId} roli "${auth.activeRole.role}", kutilgan: ${[...allowed].join(',')}`,
        );
      }
    };
  };

  // ─────────────────────────────────────────────────────────────────
  // [3] requirePermission — ruxsat bo'yicha cheklov (VA mantiqi)
  // ─────────────────────────────────────────────────────────────────
  const requirePermission = (...permissions: Permission[]): preHandlerHookHandler => {
    return async (request) => {
      const auth = getAuth(request);

      const missing = permissions.filter((p) => !auth.permissions.has(p));
      if (missing.length > 0) {
        throw AppError.forbidden(
          ErrorCode.INSUFFICIENT_PERMISSION,
          'Bu amal uchun ruxsatingiz yo\'q',
          `user=${auth.userId} rol="${auth.activeRole.role}" yetishmaydi: ${missing.join(',')}`,
        );
      }
    };
  };

  // ─────────────────────────────────────────────────────────────────
  // [4] requireAnyPermission — YOKI mantiqi
  //     Masalan: SUPER_ADMIN (:neighborhood) yoki ADMIN (:all) kirishi mumkin
  // ─────────────────────────────────────────────────────────────────
  const requireAnyPermission = (...permissions: Permission[]): preHandlerHookHandler => {
    return async (request) => {
      const auth = getAuth(request);

      const hasAny = permissions.some((p) => auth.permissions.has(p));
      if (!hasAny) {
        throw AppError.forbidden(
          ErrorCode.INSUFFICIENT_PERMISSION,
          'Bu amal uchun ruxsatingiz yo\'q',
          `user=${auth.userId} rol="${auth.activeRole.role}" da quyidagilardan hech biri yo'q: ` +
            permissions.join(','),
        );
      }
    };
  };

  fastify.decorate('requireAuth', requireAuth);
  fastify.decorate('requireRole', requireRole);
  fastify.decorate('requirePermission', requirePermission);
  fastify.decorate('requireAnyPermission', requireAnyPermission);
}

// `fastify-plugin` bilan o'raymiz, aks holda decorator'lar plugin
// encapsulation ichida qolib, boshqa route'larga ko'rinmaydi.
export default fp(authPlugin, {
  name: 'auth-plugin',
  dependencies: ['services-plugin'],
});
