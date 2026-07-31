import { mkdirSync } from 'node:fs';
import path from 'node:path';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { loadEnv } from './config/env';
import { adminGlobalRoutes } from './modules/admin/admin-global.routes';
import { adminAnalyticsRoutes } from './modules/admin/admin-analytics.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { balanceAdminRoutes } from './modules/balances/balance-admin.routes';
import { adminCourierRoutes } from './modules/couriers/admin-courier.routes';
import { courierOwnerRoutes } from './modules/couriers/courier-owner.routes';
import { customerRoutes } from './modules/customer/customer.routes';
import { inviteCodeRoutes } from './modules/invite-codes/invite-code.routes';
import { adminOrderRoutes } from './modules/orders/admin-order.routes';
import { adminSettingsRoutes } from './modules/settings/admin-settings.routes';
import { adminStoreRoutes } from './modules/stores/admin-store.routes';
import { storeOwnerRoutes } from './modules/stores/store-owner.routes';
import { telegramBotRoutes } from './modules/telegram-bot/telegram-bot.routes';
import { telegramHealthRoutes } from './modules/telegram-bot/telegram-health.routes';
import { adminUserRoutes } from './modules/users/admin-user.routes';
import { websocketRoutes } from './modules/websocket/websocket.route';
import authPlugin from './plugins/auth.plugin';
import servicesPlugin from './plugins/services.plugin';
import { registerErrorHandler } from './shared/errors/error-handler';
import { sessionOrIpKey } from './shared/utils/rate-limit-key';

export async function buildApp(): Promise<FastifyInstance> {
  const env = loadEnv();

  const fastify = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'info' : 'debug',
      redact: {
        // Log'ga sir tushishining oldini olamiz. Ayniqsa `initData` —
        // u haqiqiy hash'ni o'z ichiga oladi va log'dan o'g'irlansa
        // qayta ishlatilishi mumkin.
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.body.initData',
          'req.body.refreshToken',
          'res.headers["set-cookie"]',
        ],
        censor: '[REDACTED]',
      },
    },
    // Nginx orqasida ishlaydi — haqiqiy client IP'ni X-Forwarded-For'dan olamiz.
    // Bu rate limiting to'g'ri ishlashi uchun SHART, aks holda barcha so'rovlar
    // bitta IP (proxy) dan kelgandek ko'rinadi.
    trustProxy: true,
    bodyLimit: 1024 * 256,
  });

  /**
   * Bo'sh JSON tanani `{}` sifatida qabul qilish.
   *
   * Fastify sukut bo'yicha `Content-Type: application/json` bilan kelgan
   * bo'sh tanani rad etadi (`FST_ERR_CTP_EMPTY_JSON_BODY` → 400). Lekin
   * ko'p HTTP client (jumladan `fetch`) tanasiz POST yuborganda ham bu
   * header'ni qo'yadi.
   *
   * Bizda tanasi IXTIYORIY bo'lgan endpoint'lar bor (`/auth/logout`,
   * `/invite-codes/:id/revoke`, kelajakda `/orders/:id/accept` va h.k.) —
   * ular tanasiz chaqirilganda 400 emas, normal ishlashi kerak.
   *
   * Bu xatoni e2e test topgan.
   */
  fastify.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (_request, body: string, done) => {
      if (body === '' || body === undefined) {
        done(null, {});
        return;
      }
      try {
        done(null, JSON.parse(body));
      } catch (error) {
        // Buzilgan JSON — bu haqiqiy client xatosi, 400 to'g'ri javob.
        const err = error as Error & { statusCode?: number };
        err.statusCode = 400;
        done(err, undefined);
      }
    },
  );

  registerErrorHandler(fastify);

  await fastify.register(helmet, { contentSecurityPolicy: false });

  await fastify.register(cors, {
    /**
     * VAQTINCHALIK: barcha origin'lar uchun ochiq.
     *
     * ══════════════════════════════════════════════════════════════════
     *  Bu ataylab qilingan, lekin doimiy YECHIM EMAS.
     *
     *  Nima uchun hozir jiddiy emas: autentifikatsiya `Authorization:
     *  Bearer` sarlavhasi orqali ketadi va token `localStorage` da
     *  saqlanadi. Brauzer bu tokenni boshqa sayt so'rovlariga
     *  O'Z-O'ZIDAN qo'shmaydi, va begona origin `localStorage` ni
     *  o'qiy olmaydi. Ya'ni klassik CSRF yo'li ochilmaydi.
     *
     *  NIMA O'ZGARSA — DARHOL XAVFLI BO'LADI: agar kelajakda auth
     *  cookie'ga ko'chirilsa, `origin: true` + `credentials: true`
     *  birikmasi istalgan saytga foydalanuvchi nomidan so'rov yuborish
     *  imkonini beradi. Cookie joriy qilinsa, bu yerni O'SHA ONDA
     *  aniq ro'yxatga qaytarish shart:
     *
     *      origin: [/\.qorgon\.uz$/]
     *
     *  Himoyaning asosiy qatlami baribir CORS emas: har bir endpoint
     *  `requireAuth` + `requirePermission` bilan qo'riqlanadi va rol
     *  tokendan olinadi, client'dan emas.
     * ══════════════════════════════════════════════════════════════════
     */
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Active-Role'],
  });

  await fastify.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
    // Global limit ham sessiya bo'yicha — CGNAT muammosi (§sessionOrIpKey).
    // Autentifikatsiyasiz so'rovlar (login) IP bo'yicha qoladi.
    keyGenerator: sessionOrIpKey,
  });

  await fastify.register(servicesPlugin);
  await fastify.register(authPlugin);
  await fastify.register(fastifyWebsocket);

  // Do'kon rasmi yuklash. `bodyLimit` (yuqorida, JSON uchun) bu yerga
  // TA'SIR QILMAYDI — multipart o'z oqimi bilan alohida ishlaydi.
  // Haqiqiy hajm cheklovi `StoreImageService` ichida (1 MB) tekshiriladi;
  // `fileSize` shu yerda faqat XAVFSIZLIK to'sig'i sifatida biroz
  // kattaroq qilib qo'yilgan — aniq xato xabari servis darajasida.
  await fastify.register(multipart, {
    limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  });

  // Yuklangan rasmlar shu yerdan ochiq o'qiladi:
  // https://api.<domen>/uploads/stores/<uuid>.jpg
  //
  // Papka oldindan yaratiladi — aks holda birinchi ishga tushishda
  // (hali birorta rasm yuklanmagan bo'lsa) `@fastify/static` faqat
  // ogohlantirish yozadi, lekin biz buni kutmasdan hal qilamiz.
  mkdirSync(path.resolve(env.UPLOADS_DIR, 'stores'), { recursive: true });

  await fastify.register(fastifyStatic, {
    root: path.resolve(env.UPLOADS_DIR),
    prefix: '/uploads/',
    // Faqat statik fayl berish — papka mazmunini ko'rsatmaymiz.
    list: false,
    // `helmet` global sukut bo'yicha `Cross-Origin-Resource-Policy:
    // same-origin` qo'yadi — bu rasmni BOSHQA origin'dan (mini-app
    // `app.<domen>`, admin `admin.<domen>`) <img> orqali yuklashni
    // brauzerda BLOKLAYDI, garchi CORS/CSP muammosiz bo'lsa ham (CORP
    // alohida, mustaqil mexanizm). Rasmlar ochiq va sirsiz, shuning
    // uchun bu yerda ataylab bo'shatiladi — qolgan JSON API'ga
    // tegmaydi.
    setHeaders: (reply) => {
      reply.header('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });

  await fastify.register(authRoutes, { prefix: '/api/v1/auth' });
  await fastify.register(inviteCodeRoutes, { prefix: '/api/v1/invite-codes' });
  await fastify.register(customerRoutes, { prefix: '/api/v1' });
  await fastify.register(storeOwnerRoutes, { prefix: '/api/v1' });
  await fastify.register(courierOwnerRoutes, { prefix: '/api/v1' });
  await fastify.register(balanceAdminRoutes, { prefix: '/api/v1' });
  await fastify.register(adminStoreRoutes, { prefix: '/api/v1' });
  await fastify.register(adminCourierRoutes, { prefix: '/api/v1' });
  await fastify.register(adminSettingsRoutes, { prefix: '/api/v1' });
  await fastify.register(adminUserRoutes, { prefix: '/api/v1' });
  await fastify.register(adminOrderRoutes, { prefix: '/api/v1' });
  await fastify.register(adminGlobalRoutes, { prefix: '/api/v1' });
  await fastify.register(adminAnalyticsRoutes, { prefix: '/api/v1' });
  // Webhook'dan FARQLI o'laroq sirga bog'liq emas: bu oddiy admin
  // ro'yxati va webhook o'rnatilmagan bo'lsa ham (403 xatolari orqali
  // to'ldiriladi) ma'noga ega.
  await fastify.register(telegramHealthRoutes, { prefix: '/api/v1' });

  // ── Telegram bot webhook ───────────────────────────────────────────
  // Faqat sir o'rnatilgan bo'lsa: sirsiz ochiq webhook qoldirilmaydi.
  // Bot `/start` ga "Dostavka qilish" (Mini App) tugmasi bilan javob beradi.
  if (env.TELEGRAM_WEBHOOK_SECRET) {
    await fastify.register(telegramBotRoutes, { prefix: '/api/v1' });
  }

  // ── WebSocket Endpoint ─────────────────────────────────────────────
  // Auth va event yo'naltirish mantiqi `modules/websocket` ichida.
  await fastify.register(websocketRoutes, { prefix: '/api/v1' });

  fastify.get('/health', async () => ({ status: 'ok' }));

  return fastify;
}
