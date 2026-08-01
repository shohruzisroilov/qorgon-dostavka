import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  telegramLoginSchema,
  deviceAuthPollSchema,
  passwordLoginSchema,
  refreshTokenSchema,
  logoutSchema,
  changePasswordSchema,
} from '@qorgon/shared';
import { DeviceAuthStatus, type DeviceAuthPollDto } from '@qorgon/types';
import { getAuth } from '../../plugins/auth.plugin';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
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

  // ── POST /auth/device/start — Native ilova logini boshlash ────────
  //
  // Native ilovada `initData` YO'Q — u faqat Telegram WebView ichida
  // mavjud. Shuning uchun ishonch Telegram botining o'zidan olinadi:
  // to'liq oqim `device-auth.service.ts` izohida.
  fastify.post(
    '/device/start',
    {
      config: {
        // Har chaqiruv Redis'da yozuv yaratadi. Cheklovsiz bo'lsa, bu
        // arzon xotira to'ldirish kanali bo'lardi.
        rateLimit: { max: 10, timeWindow: '1 minute' },
      },
    },
    async (_request, reply) => {
      const start = await fastify.deviceAuthService.start();
      return reply.code(201).send({ data: start });
    },
  );

  // ── POST /auth/device/poll — so'rov holatini so'rash ──────────────
  fastify.post(
    '/device/poll',
    {
      config: {
        // Ilova ~2 soniyada bir so'raydi (daqiqasiga ~30). 60 — ikki
        // barobar zaxira, lekin cheksiz emas: `pollSecret` ni taxmin
        // qilishga urinish amaliy bo'lmasin.
        rateLimit: { max: 60, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const { nonce, pollSecret } = deviceAuthPollSchema.parse(request.body);
      const result = await fastify.deviceAuthService.poll(nonce, pollSecret);

      // 410 Gone — so'rov yo'q, eskirgan, allaqachon ishlatilgan yoki
      // `pollSecret` mos kelmadi. To'rtalasi bir xil javob beradi
      // (sabab servis izohida) va ilova uchun yagona to'g'ri harakat
      // bir xil: qaytadan boshlash.
      if (!result) {
        throw new AppError({
          statusCode: 410,
          code: ErrorCode.NOT_FOUND,
          message: 'Kirish so\'rovi eskirgan — qaytadan boshlang',
          internalDetail: 'device-auth: yozuv topilmadi yoki pollSecret mos kelmadi',
        });
      }

      if (result.status !== DeviceAuthStatus.CONFIRMED) {
        return reply.send({
          data: { status: result.status, session: null } satisfies DeviceAuthPollDto,
        });
      }

      // DIQQAT: `poll` yozuvni ALLAQACHON o'chirdi. Ya'ni quyidagi
      // chaqiruv xato bersa (masalan hisob bloklangan), so'rov
      // qaytmaydi va foydalanuvchi qaytadan boshlaydi.
      //
      // Bu ataylab: yozuvni sessiya muvaffaqiyatli ochilgandan KEYIN
      // o'chirish, xato holatlarda uni tirik qoldirardi va bir
      // martalik kafolat yo'qolardi.
      const session = await fastify.authService.loginWithTelegramUser(
        result.user,
        sessionMetadata(request),
      );

      return reply.send({
        data: { status: DeviceAuthStatus.CONFIRMED, session } satisfies DeviceAuthPollDto,
      });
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

    // Client shu javob asosida UI'ni quradi: qaysi interfeysni ochadi,
    // qaysi tugmalarni ko'rsatadi. Lekin bu FAQAT UI uchun — har bir
    // amal baribir serverda qayta tekshiriladi.
    return reply.send({
      data: {
        userId: auth.userId,
        telegramId: auth.telegramId,
        role: auth.activeRole,
        permissions: [...auth.permissions],
      },
    });
  });

  // `POST /auth/roles/switch` olib tashlandi — bitta userda bitta rol
  // bo'lgach, almashtiriladigan narsa qolmadi.
}
