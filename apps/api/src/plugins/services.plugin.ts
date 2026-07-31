import { PrismaClient } from '@prisma/client';
import { PasswordService } from '@qorgon/crypto';
import type { FastifyInstance } from 'fastify';
import fp from 'fastify-plugin';
import Redis from 'ioredis';
import { loadEnv } from '../config/env';
import { AuthService } from '../modules/auth/auth.service';
import { IdentityService } from '../modules/auth/identity.service';
import { TelegramVerifyService } from '../modules/auth/telegram-verify.service';
import { TokenService } from '../modules/auth/token.service';
import { BalanceService } from '../modules/balances/balance.service';
import { CourierService } from '../modules/couriers/courier.service';
import { InviteCodeRepository } from '../modules/invite-codes/invite-code.repository';
import { InviteCodeService } from '../modules/invite-codes/invite-code.service';
import { NeighborhoodService } from '../modules/neighborhoods/neighborhood.service';
import { OrderExpiryJob } from '../modules/orders/order-expiry.job';
import { OrderReminderJob } from '../modules/orders/order-reminder.job';
import { ShiftReminderJob } from '../modules/orders/shift-reminder.job';
import { OrderService } from '../modules/orders/order.service';
import { RoleClaimService } from '../modules/roles/role-claim.service';
import { SettingsService } from '../modules/settings/settings.service';
import { StoreImageService } from '../modules/stores/store-image.service';
import { StoreService } from '../modules/stores/store.service';
import { TelegramBotService } from '../modules/telegram-bot/telegram-bot.service';
import { TelegramReachabilityService } from '../modules/telegram-bot/telegram-reachability.service';
import { UserService } from '../modules/users/user.service';
import { RealtimePublisher } from '../modules/websocket/realtime.publisher';
import { WebSocketService } from '../modules/websocket/websocket.service';
import { AuditService } from '../shared/services/audit.service';

declare module 'fastify' {
  interface FastifyInstance {
    prisma: PrismaClient;
    redis: Redis;
    tokenService: TokenService;
    identityService: IdentityService;
    authService: AuthService;
    passwordService: PasswordService;
    roleClaimService: RoleClaimService;
    auditService: AuditService;
    inviteCodeService: InviteCodeService;
    settingsService: SettingsService;
    neighborhoodService: NeighborhoodService;
    userService: UserService;
    storeService: StoreService;
    storeImageService: StoreImageService;
    orderService: OrderService;
    orderExpiryJob: OrderExpiryJob;
    orderReminderJob: OrderReminderJob;
    shiftReminderJob: ShiftReminderJob;
    balanceService: BalanceService;
    courierService: CourierService;
    webSocketService: WebSocketService;
    realtimePublisher: RealtimePublisher;
    telegramBotService: TelegramBotService;
    telegramReachabilityService: TelegramReachabilityService;
  }
}

/**
 * Dependency injection kompozitsiya nuqtasi.
 *
 * Servislar konstruktor orqali bog'lanadi (import qilib global singleton
 * yaratish o'rniga) — bu testda har birini soxta (mock) bilan almashtirish
 * imkonini beradi. Masalan TelegramVerifyService'ga `now: () => fakeDate`
 * berib, `auth_date` freshness mantiqini vaqtga bog'liq bo'lmagan holda
 * test qilish mumkin.
 */
async function servicesPlugin(fastify: FastifyInstance): Promise<void> {
  const env = loadEnv();

  const prisma = new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
  await prisma.$connect();

  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    // Redis o'chsa, so'rovlar cheksiz kutib qolmasin — tez fail bo'lib,
    // IdentityService DB'ga tushib ketsin.
    enableOfflineQueue: false,
  });

  redis.on('error', (err) => fastify.log.error({ err }, 'Redis xatosi'));

  const telegramVerify = new TelegramVerifyService({
    botToken: env.TELEGRAM_BOT_TOKEN,
    maxAgeSeconds: env.TELEGRAM_INITDATA_MAX_AGE_SECONDS,
  });

  const tokenService = new TokenService(prisma, {
    secret: env.JWT_SECRET,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    accessTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  });

  const identityService = new IdentityService(prisma, redis, env.AUTH_CACHE_TTL_SECONDS);
  const passwordService = new PasswordService();

  fastify.decorate('prisma', prisma);
  fastify.decorate('redis', redis);
  fastify.decorate('tokenService', tokenService);
  fastify.decorate('identityService', identityService);
  fastify.decorate(
    'authService',
    new AuthService(prisma, telegramVerify, tokenService, identityService, passwordService),
  );
  fastify.decorate('passwordService', passwordService);

  // Yuborish natijasi → DB belgisi. Ikki servis bir-birini BILMAYDI:
  // bot faqat Telegram bilan, reachability faqat Prisma bilan
  // gaplashadi; ularni shu yerda ulaymiz.
  const telegramReachabilityService = new TelegramReachabilityService(prisma);
  fastify.decorate('telegramReachabilityService', telegramReachabilityService);

  const telegramBotService = new TelegramBotService({
    botToken: env.TELEGRAM_BOT_TOKEN,
    miniAppUrl: env.TELEGRAM_MINI_APP_URL,
    logger: fastify.log,
    onDeliveryResult: (result) => {
      // Push oqimini bloklamaslik uchun `void` — buyurtma bildirishnomasi
      // DB yozuvini kutib turmasligi kerak. Xato ichkarida yutiladi.
      const task = result.unreachable
        ? telegramReachabilityService.markUnreachable(result.chatId, result.description ?? null)
        : result.ok
          ? telegramReachabilityService.markReachable(result.chatId)
          : null;

      void task?.catch((err) =>
        fastify.log.error({ err, chatId: result.chatId }, 'Telegram aloqa holati saqlanmadi'),
      );
    },
  });
  fastify.decorate('telegramBotService', telegramBotService);

  const auditService = new AuditService(prisma);
  fastify.decorate('auditService', auditService);

  fastify.decorate(
    'inviteCodeService',
    new InviteCodeService(
      prisma,
      new InviteCodeRepository(prisma),
      identityService,
      auditService,
      {
        botUsername: env.TELEGRAM_BOT_USERNAME,
        miniAppShortName: env.TELEGRAM_MINI_APP_SHORT_NAME,
      },
    ),
  );

  // ── Customer oqimi servislari ────────────────────────────────────
  // Bog'liqlik zanjiri: Neighborhood → User → Store → Order
  const settingsService = new SettingsService(prisma, redis);
  const subRedis = redis.duplicate();
  const webSocketService = new WebSocketService(fastify.log, redis, subRedis);
  const realtimePublisher = new RealtimePublisher(webSocketService);
  const balanceService = new BalanceService(
    prisma,
    settingsService,
    auditService,
    realtimePublisher,
  );
  const courierService = new CourierService(prisma);
  const neighborhoodService = new NeighborhoodService(prisma);
  const roleClaimService = new RoleClaimService(prisma, identityService);
  const userService = new UserService(
    prisma,
    identityService,
    neighborhoodService,
    roleClaimService,
  );
  const storeImageService = new StoreImageService(env.UPLOADS_DIR);
  const storeService = new StoreService(prisma, userService, storeImageService);
  const orderService = new OrderService(
    prisma,
    userService,
    storeService,
    settingsService,
    balanceService,
    realtimePublisher,
    telegramBotService,
    redis,
  );

  fastify.decorate('settingsService', settingsService);
  fastify.decorate('balanceService', balanceService);
  fastify.decorate('courierService', courierService);
  fastify.decorate('webSocketService', webSocketService);
  fastify.decorate('realtimePublisher', realtimePublisher);
  fastify.decorate('neighborhoodService', neighborhoodService);
  fastify.decorate('roleClaimService', roleClaimService);
  fastify.decorate('userService', userService);
  fastify.decorate('storeService', storeService);
  fastify.decorate('storeImageService', storeImageService);
  fastify.decorate('orderService', orderService);

  const orderExpiryJob = new OrderExpiryJob(
    prisma,
    redis,
    fastify.log,
    realtimePublisher,
    telegramBotService,
  );
  fastify.decorate('orderExpiryJob', orderExpiryJob);

  const orderReminderJob = new OrderReminderJob(prisma, redis, fastify.log, telegramBotService);
  fastify.decorate('orderReminderJob', orderReminderJob);

  const shiftReminderJob = new ShiftReminderJob(prisma, redis, fastify.log, telegramBotService);
  fastify.decorate('shiftReminderJob', shiftReminderJob);

  // Job serverga ulanish tayyor bo'lgach ishga tushadi.
  fastify.addHook('onReady', async () => {
    orderExpiryJob.start();
    orderReminderJob.start();
    shiftReminderJob.start();
    // Heartbeat sikli — o'lik ulanishlarni tozalaydi va token
    // muddati o'tganlarini yopadi.
    webSocketService.start();
  });

  fastify.addHook('onClose', async () => {
    orderExpiryJob.stop();
    orderReminderJob.stop();
    shiftReminderJob.stop();
    // Clientlarga "server ketdi" kodini beradi — ular darhol qayta ulanadi.
    webSocketService.stop();
    await prisma.$disconnect();
    redis.disconnect();
    subRedis.disconnect();
  });
}

export default fp(servicesPlugin, { name: 'services-plugin' });
