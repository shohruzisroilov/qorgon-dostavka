import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';

/**
 * `/uploads/*` javobida `Cross-Origin-Resource-Policy` sarlavhasi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor — jimgina sinadigan xato turi
 *
 *  `helmet` GLOBAL sukut bo'yicha `Cross-Origin-Resource-Policy:
 *  same-origin` qo'yadi. Do'kon rasmi esa `api.<domen>`da, mini-app
 *  va admin esa BOSHQA subdomenda (`app.<domen>`, `admin.<domen>`) —
 *  brauzer nuqtai nazaridan bular BOSHQA-BOSHQA origin. `same-origin`
 *  qolsa, brauzer <img> so'rovini muvaffaqiyatli oladi-yu, lekin
 *  RENDER QILISHDAN BOSH TORTADI — na konsolda aniq API xatosi, na
 *  network tab'da 4xx/5xx, faqat bo'sh (buzilgan) rasm ikonkasi.
 *  Bu ham CORS'dan MUSTAQIL mexanizm, ya'ni CORS sozlamalari to'g'ri
 *  bo'lsa ham bloklanadi.
 *
 *  Nega to'liq `buildApp()` emas: u haqiqiy Postgres'ga ulanishni
 *  talab qiladi (`prisma.$connect()` — servicesPlugin). Bu yerda
 *  aynan `app.ts`dagi bilan BIR XIL ikkita plagin (`helmet` +
 *  `@fastify/static`, bir xil `setHeaders`) minimal ilovada
 *  qurilib, ular orasidagi haqiqiy o'zaro ta'sir (sarlavha kim
 *  OXIRGI yozadi) sinaladi — DB shart emas.
 * ══════════════════════════════════════════════════════════════════════
 */

let app: FastifyInstance;
let uploadsDir: string;

beforeAll(async () => {
  uploadsDir = await mkdtemp(path.join(os.tmpdir(), 'qorgon-uploads-cors-'));
  await mkdir(path.join(uploadsDir, 'stores'), { recursive: true });
  await writeFile(path.join(uploadsDir, 'stores', 'test.jpg'), Buffer.from('fake-image-bytes'));

  app = Fastify();
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/uploads/',
    list: false,
    setHeaders: (reply) => {
      reply.header('Cross-Origin-Resource-Policy', 'cross-origin');
    },
  });
  app.get('/health', async () => ({ status: 'ok' }));

  await app.ready();
});

afterAll(async () => {
  await app.close();
  await rm(uploadsDir, { recursive: true, force: true });
});

describe('/uploads static — CORP sarlavhasi', () => {
  it('rasm javobida CORP "cross-origin" (boshqa domendan <img> ishlashi uchun)', async () => {
    const res = await app.inject({ method: 'GET', url: '/uploads/stores/test.jpg' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
  });

  it('mavjud bo\'lmagan fayl uchun 404 (papka mazmuni ochilmasin)', async () => {
    const res = await app.inject({ method: 'GET', url: '/uploads/stores/yoq.jpg' });
    expect(res.statusCode).toBe(404);
  });

  it('boshqa (JSON) endpoint\'lar CORP\'ni O\'ZGARTIRMAGAN — global helmet siyosati saqlanadi', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
  });
});
