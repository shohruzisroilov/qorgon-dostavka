import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  telegramLoginSchema,
  passwordLoginSchema,
  refreshTokenSchema,
  logoutSchema,
  switchRoleSchema,
  changePasswordSchema,
} from '@qorgon/shared';
import { getAuth } from '../../plugins/auth.plugin';
import type { SessionMetadata } from './token.service';

function sessionMetadata(request: FastifyRequest): SessionMetadata {
  return {
    userAgent: request.headers['user-agent'],
    ipAddress: request.ip,
  };
}

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  // ── POST /auth/telegram — Mini App login ──────────────────────────
  fastify.post(
    '/telegram',
    {
      config: {
        // Login endpoint'i eng ko'p hujumga uchraydigan nuqta.
        // IP bo'yicha qattiq cheklov: initData'ni brute-force qilishga urinish
        // amaliy bo'lmasin.
        rateLimit: { max: 10, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const { initData } = telegramLoginSchema.parse(request.body);
      const session = await fastify.authService.loginWithTelegram(
        initData,
        sessionMetadata(request),
      );
      return reply.code(200).send({ data: session });
    },
  );

  // ── POST /auth/login — Admin sayti logini ─────────────────────────
  fastify.post(
    '/login',
    {
      config: {
        // Telegram loginidan QATTIQROQ cheklov: u yerda hujumchi
        // haqiqiy imzoni yasay olmaydi, bu yerda esa parol taxmin
        // qilinishi mumkin. Daqiqasiga 5 ta urinish odam uchun
        // yetarli, avtomatlashtirilgan tanlov uchun esa amaliy emas.
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const credentials = passwordLoginSchema.parse(request.body);
      const session = await fastify.authService.loginWithPassword(
        credentials,
        sessionMetadata(request),
      );
      return reply.code(200).send({ data: session });
    },
  );

  // ── POST /auth/password — O'z parolini o'zgartirish ───────────────
  //
  // ESKI parol so'raladi. Sababi: sessiya o'g'irlangan bo'lsa,
  // hujumchi parolni almashtirib egasini butunlay chiqarib
  // yuborardi. Eski parolni bilish esa faqat haqiqiy egasida bo'ladi.
  fastify.post(
    '/password',
    {
      preHandler: [fastify.requireAuth],
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const auth = getAuth(request);
      const { currentPassword, newPassword } = changePasswordSchema.parse(request.body);

      await fastify.authService.changePassword(auth.userId, currentPassword, newPassword);

      // Parol almashgach barcha sessiyalar yopiladi — shu qurilma ham.
      // Foydalanuvchi yangi parol bilan qaytadan kiradi. Bu ataylab:
      // parol o'zgartirishning butun maqsadi begona sessiyalarni
      // uzish, o'zinikini saqlab qolish emas.
      return reply.send({ success: true });
    },
  );

  // ── POST /auth/refresh ────────────────────────────────────────────
  fastify.post(
    '/refresh',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { refreshToken } = refreshTokenSchema.parse(request.body);
      const session = await fastify.authService.refresh(refreshToken, sessionMetadata(request));
      return reply.code(200).send({ data: session });
    },
  );

  // ── POST /auth/logout ─────────────────────────────────────────────
  fastify.post(
    '/logout',
    { preHandler: fastify.requireAuth },
    async (request, reply) => {
      const auth = getAuth(request);
      const { refreshToken, allDevices } = logoutSchema.parse(request.body ?? {});

      await fastify.authService.logout({ userId: auth.userId, refreshToken, allDevices });
      return reply.code(204).send();
    },
  );

  // ── GET /auth/me — joriy kontekst ─────────────────────────────────
  fastify.get('/me', { preHandler: fastify.requireAuth }, async (request, reply) => {
    const auth = getAuth(request);

    // Client shu javob asosida UI'ni quradi: qaysi rollarga o'ta oladi,
    // qaysi tugmalarni ko'rsatadi. Lekin bu FAQAT UI uchun — har bir
    // amal baribir serverda qayta tekshiriladi.
    return reply.send({
      data: {
        userId: auth.userId,
        telegramId: auth.telegramId,
        roles: auth.roles,
        activeRole: auth.activeRole,
        permissions: [...auth.permissions],
      },
    });
  });

  // ── POST /auth/roles/switch — doimiy rol almashtirish ─────────────
  fastify.post(
    '/roles/switch',
    { preHandler: fastify.requireAuth },
    async (request, reply) => {
      const auth = getAuth(request);
      const { userRoleId } = switchRoleSchema.parse(request.body);

      const result = await fastify.roleSwitchService.switchRole(auth, userRoleId);
      return reply.send({ data: result });
    },
  );
}
