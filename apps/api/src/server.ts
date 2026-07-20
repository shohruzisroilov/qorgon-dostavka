import { buildApp } from './app';
import { loadEnv } from './config/env';

/**
 * Server bootstrap va graceful shutdown.
 */
async function start(): Promise<void> {
  // Env eng birinchi yuklanadi — noto'g'ri konfiguratsiya bilan server
  // umuman ko'tarilmasligi kerak (fail fast).
  //
  // `process.env` ni kim to'ldiradi:
  //  • development — `--env-file=../../.env` (package.json dagi `dev`)
  //  • production  — konteyner muhiti (docker-compose `environment:`)
  //
  // Ilgari bu ishlagan, lekin TASODIFAN: hech kim `.env` ni oshkor
  // yuklamasdi, `@prisma/client` esa import qilinganda o'z yonidagi
  // `packages/database/.env` ni o'qirdi — va o'sha faylda `JWT_SECRET`
  // ham bor edi. Ya'ni import tartibi o'zgarsa server sirsiz qolardi.
  const env = loadEnv();
  const app = await buildApp();

  /**
   * Graceful shutdown.
   *
   * Nega kerak: deploy paytida container SIGTERM oladi. Darhol o'lsa,
   * o'sha lahzada ishlab turgan so'rovlar uziladi — jumladan balans
   * yechish tranzaksiyasi ham. Fastify `close()` yangi ulanishlarni
   * to'xtatadi va mavjudlarini tugatishga imkon beradi.
   */
  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return; // takroriy signalni e'tiborsiz qoldiramiz
    shuttingDown = true;

    app.log.info({ signal }, 'Shutdown boshlandi');

    // Qattiq chegara: agar 15 soniyada tugamasa, majburan chiqamiz.
    // Aks holda osilib qolgan ulanish deploy'ni cheksiz bloklashi mumkin.
    const forceExit = setTimeout(() => {
      app.log.error('Graceful shutdown 15s ichida tugamadi — majburiy chiqish');
      process.exit(1);
    }, 15_000);
    forceExit.unref();

    try {
      // `onClose` hook Prisma va Redis ulanishlarini yopadi
      // (services.plugin.ts da ro'yxatdan o'tgan).
      await app.close();
      app.log.info('Shutdown tugadi');
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Shutdown xatosi');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  // Ushlanmagan xatolar — log qilib, chiqamiz. Noaniq holatda ishlashda
  // davom etish moliyaviy tizimda xavfli.
  process.on('unhandledRejection', (reason) => {
    app.log.fatal({ reason }, 'Ushlanmagan promise rejection');
    void shutdown('unhandledRejection');
  });

  process.on('uncaughtException', (error) => {
    app.log.fatal({ err: error }, 'Ushlanmagan exception');
    void shutdown('uncaughtException');
  });

  try {
    // `0.0.0.0` — container ichida tashqi ulanishlarni qabul qilish uchun
    // shart. `localhost` bo'lsa, Nginx/host container'ga yeta olmaydi.
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
  } catch (error) {
    app.log.fatal({ err: error }, 'Server ishga tushmadi');
    process.exit(1);
  }
}

void start();
