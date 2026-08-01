import { z } from 'zod';

/**
 * Environment validatsiyasi — dastur ishga tushishida BIR MARTA.
 *
 * Nega bu muhim: `process.env.JWT_SECRET` `undefined` bo'lsa va biz uni
 * runtime'da tekshirmasak, `jose` bo'sh kalit bilan token imzolab yuborishi
 * yoki so'rov paytida crash bo'lishi mumkin. Bootstrap'da fail qilish
 * ("fail fast") — production'da noto'g'ri konfiguratsiya bilan ishlab
 * turgan serverdan ancha xavfsiz.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  /**
   * 32+ bayt kerak: HS256 kalitining entropiyasi hash uzunligidan kam bo'lmasligi
   * kerak, aks holda brute-force amaliy bo'lib qoladi.
   */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET kamida 32 belgidan iborat bo\'lishi kerak'),
  JWT_ISSUER: z.string().default('qorgon-api'),
  JWT_AUDIENCE: z.string().default('qorgon-clients'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15 daq
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

  TELEGRAM_BOT_TOKEN: z.string().min(1),
  /** Deep-link qurish uchun (`https://t.me/<username>/<app>?startapp=CODE`). */
  TELEGRAM_BOT_USERNAME: z.string().min(1).default('qorgon_dostavka_bot'),
  TELEGRAM_MINI_APP_SHORT_NAME: z.string().min(1).default('app'),
  /** initData qancha vaqt "yangi" hisoblanadi (replay attack oynasi). */
  TELEGRAM_INITDATA_MAX_AGE_SECONDS: z.coerce.number().int().positive().default(3600),
  /**
   * Qurilma logini so'rovi qancha yashaydi (native ilova).
   *
   * 3 daqiqa — Telegram'ni ochib, "Start" bosib, tasdiqlashga yetadi,
   * lekin o'g'irlangan deep-link uchun oyna tor qoladi. Uzaytirish
   * xavfsizlikni to'g'ridan-to'g'ri pasaytiradi.
   */
  DEVICE_AUTH_TTL_SECONDS: z.coerce.number().int().positive().max(900).default(180),
  /**
   * `/start` javobidagi "Dostavka qilish" tugmasi ochadigan Mini App
   * manzili. Telegram web_app tugmasi faqat HTTPS qabul qiladi.
   */
  TELEGRAM_MINI_APP_URL: z.string().url().default('https://app.qorgondastavka.uz'),
  /**
   * Telegram webhook'ini himoyalaydi. `setWebhook` da `secret_token`
   * sifatida beriladi va Telegram har so'rovda uni
   * `X-Telegram-Bot-Api-Secret-Token` sarlavhasida qaytaradi. Bo'sh
   * bo'lsa webhook route ro'yxatga OLINMAYDI — sirsiz ochiq qoldirmaymiz.
   */
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1).optional(),

  /** Auth kontekstini Redis'da qancha ushlab turish. Qisqa TTL = tezroq izchillik. */
  AUTH_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(300),

  /**
   * Yuklangan fayllar (do'kon rasmlari) qayerda saqlanadi. Prod'da bu
   * Docker volume'ga ishora qiladi (`infra/docker-compose.prod.yml`) —
   * aks holda har qayta deploy'da rasmlar o'chib ketardi.
   */
  UPLOADS_DIR: z.string().min(1).default('./uploads'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached) return cached;

  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Environment konfiguratsiyasi noto'g'ri:\n${issues}`);
  }

  cached = parsed.data;
  return cached;
}
