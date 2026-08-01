import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { DeviceAuthStatus, type DeviceAuthStartDto } from '@qorgon/types';
import { AppError, ErrorCode } from '../../shared/errors/app-error';
import type { TelegramUser } from './telegram-verify.service';

/**
 * Qurilma logini — native ilova (React Native) uchun.
 *
 * Oqimning NEGA shundayligi `@qorgon/types` → `DeviceAuthStatus`
 * izohida. Bu yerda — u QANDAY bajarilishi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  HOLATLAR
 *
 *    start()          → PENDING
 *    /start auth_<n>  → AWAITING_CONFIRMATION   (bot tugmali savol yuboradi)
 *    "Ha, bu men"     → CONFIRMED               (keyingi poll sessiya beradi)
 *    "Bu men emas"    → REJECTED                (sessiya berilmaydi)
 *
 *  Yozuv butunlay Redis'da yashaydi va TTL bilan o'chadi. DB'ga
 *  tegilmaydi: bu nuqtada foydalanuvchi hali noma'lum va tugallanmagan
 *  urinishlar jadvalda axlat qoldirmasligi kerak.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * NEGA IKKITA SIR — `nonce` va `pollSecret`
 *
 * `nonce` deep-link ichida ketadi, ya'ni u oshkora joylardan o'tadi:
 * Telegram chat tarixi, OS'ning "yaqinda ochilgan havolalar" ro'yxati,
 * clipboard. Uni maxfiy deb hisoblab bo'lmaydi.
 *
 * `pollSecret` esa faqat ilova xotirasida qoladi va hech qachon
 * deep-link'ga tushmaydi. Shu sababli deep-link'ni ko'rgan begona odam
 * sessiyani ololmaydi — u `pollSecret` ni bilmaydi.
 */
const TOKEN_BYTES = 32;

const KEY_PREFIX = 'device-auth:';

/**
 * Telegram `/start` parametri: 64 belgi, faqat `A-Za-z0-9_-`.
 * base64url aynan shu alifboda va 32 bayt → 43 belgi beradi.
 * `auth_` bilan 48 — chegara ichida.
 */
export const DEVICE_AUTH_START_PREFIX = 'auth_';

/** Inline tugma `callback_data` prefikslari (Telegram chegarasi — 64 bayt). */
export const DEVICE_AUTH_CONFIRM_PREFIX = 'devauth:ok:';
export const DEVICE_AUTH_REJECT_PREFIX = 'devauth:no:';

/** Ilova qanchadan keyin qayta so'rasin. */
const POLL_INTERVAL_SECONDS = 2;

/** Redis'dagi yozuv. Xom sirlar EMAS — faqat xeshlar. */
const storedRequestSchema = z.object({
  pollSecretHash: z.string().length(64),
  status: z.enum([
    DeviceAuthStatus.PENDING,
    DeviceAuthStatus.AWAITING_CONFIRMATION,
    DeviceAuthStatus.CONFIRMED,
    DeviceAuthStatus.REJECTED,
  ]),
  /**
   * `/start` yuborilgandan keyin to'ldiriladi. Telegram'ning snake_case
   * shakli saqlanadi, chunki `authService.loginWithTelegramUser` aynan
   * shuni kutadi — Mini App oqimi bilan bir xil.
   */
  user: z
    .object({
      id: z.number(),
      first_name: z.string(),
      last_name: z.string().optional(),
      username: z.string().optional(),
      language_code: z.string().optional(),
    })
    .optional(),
});

type StoredRequest = z.infer<typeof storedRequestSchema>;

/**
 * Poll natijasi.
 *
 * `null` — so'rov topilmadi, muddati o'tdi, allaqachon ishlatildi yoki
 * `pollSecret` mos kelmadi. To'rtalasi ATAYLAB bir xil: farqli bo'lsa,
 * hujumchi javoblarga qarab qaysi `nonce` lar mavjudligini aniqlab
 * olardi.
 */
export type DeviceAuthPollResult =
  | { status: typeof DeviceAuthStatus.PENDING }
  | { status: typeof DeviceAuthStatus.AWAITING_CONFIRMATION }
  | { status: typeof DeviceAuthStatus.REJECTED }
  | { status: typeof DeviceAuthStatus.CONFIRMED; user: TelegramUser };

/** Bot webhook'i ko'radigan natija — qanday javob yozishni shu hal qiladi. */
export type DeviceAuthTransition = 'ok' | 'gone' | 'wrong-user';

export interface DeviceAuthOptions {
  botUsername: string;
  ttlSeconds: number;
}

export class DeviceAuthService {
  constructor(
    private readonly redis: Redis,
    private readonly options: DeviceAuthOptions,
  ) {}

  private static generateToken(): string {
    return randomBytes(TOKEN_BYTES).toString('base64url');
  }

  /** Xom sir hech qachon saqlanmaydi — refresh tokenlardagi bilan bir xil qoida. */
  private static hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private key(nonce: string): string {
    return `${KEY_PREFIX}${DeviceAuthService.hash(nonce)}`;
  }

  // ───────────────────────────────────────────────────────────────────
  // 1. Ilova so'rov ochadi
  // ───────────────────────────────────────────────────────────────────

  async start(): Promise<DeviceAuthStartDto> {
    const nonce = DeviceAuthService.generateToken();
    const pollSecret = DeviceAuthService.generateToken();

    const payload: StoredRequest = {
      pollSecretHash: DeviceAuthService.hash(pollSecret),
      status: DeviceAuthStatus.PENDING,
    };

    await this.redis.set(this.key(nonce), JSON.stringify(payload), 'EX', this.options.ttlSeconds);

    return {
      nonce,
      pollSecret,
      deepLink: `https://t.me/${this.options.botUsername}?start=${DEVICE_AUTH_START_PREFIX}${nonce}`,
      expiresIn: this.options.ttlSeconds,
      pollIntervalSeconds: POLL_INTERVAL_SECONDS,
    };
  }

  // ───────────────────────────────────────────────────────────────────
  // 2. Bot: `/start auth_<nonce>` keldi
  // ───────────────────────────────────────────────────────────────────

  /**
   * Foydalanuvchini so'rovga bog'laydi, LEKIN hali sessiya bermaydi.
   *
   * ══════════════════════════════════════════════════════════════════
   *  NEGA BU YERDA TO'XTAYMIZ
   *
   *  `/start` bosilishining o'zi "men kirmoqchiman" degani EMAS.
   *  Hujumchi o'z qurilmasida so'rov ochib, deep-link'ni qurbonga
   *  begona bahona bilan yuborishi mumkin ("bonusni olish uchun
   *  bosing"). Qurbon Start bosardi va hujumchining kutayotgan
   *  qurilmasi uning hisobiga kirib olardi — `pollSecret` hujumchida,
   *  chunki oqimni u boshlagan.
   *
   *  Shuning uchun bot ochiq savol beradi va foydalanuvchi ATAYLAB
   *  tanlaydi. "Bonus" kutgan odam "Ilovaga kirish so'rovi" degan
   *  savolni ko'radi va rad eta oladi.
   * ══════════════════════════════════════════════════════════════════
   */
  async markAwaitingConfirmation(
    nonce: string,
    user: TelegramUser,
  ): Promise<DeviceAuthTransition> {
    const key = this.key(nonce);
    const existing = await this.load(key);

    if (!existing) return 'gone';

    // Faqat PENDING dan o'tiladi. Takroriy `/start` (yoki eski
    // deep-link qayta yuborilishi) allaqachon javob berilgan so'rovni
    // qayta ochmasligi kerak.
    if (existing.status !== DeviceAuthStatus.PENDING) return 'gone';

    await this.write(key, {
      pollSecretHash: existing.pollSecretHash,
      status: DeviceAuthStatus.AWAITING_CONFIRMATION,
      user: {
        id: user.id,
        first_name: user.first_name,
        last_name: user.last_name,
        username: user.username,
        language_code: user.language_code,
      },
    });

    return 'ok';
  }

  // ───────────────────────────────────────────────────────────────────
  // 3. Bot: tugma bosildi
  // ───────────────────────────────────────────────────────────────────

  /**
   * "Ha, bu men" / "Bu men emas".
   *
   * `telegramId` — tugmani BOSGAN odam. U `/start` yuborgan odam bilan
   * bir xil bo'lishi shart: xabar boshqa chatga uzatilsa, uni ko'rgan
   * begona odam birovning kirishini tasdiqlab (yoki rad etib)
   * yubormasligi kerak.
   */
  async resolve(
    nonce: string,
    telegramId: number,
    decision: 'confirm' | 'reject',
  ): Promise<DeviceAuthTransition> {
    const key = this.key(nonce);
    const existing = await this.load(key);

    if (!existing) return 'gone';
    if (existing.status !== DeviceAuthStatus.AWAITING_CONFIRMATION) return 'gone';
    if (existing.user?.id !== telegramId) return 'wrong-user';

    await this.write(key, {
      ...existing,
      status: decision === 'confirm' ? DeviceAuthStatus.CONFIRMED : DeviceAuthStatus.REJECTED,
    });

    return 'ok';
  }

  // ───────────────────────────────────────────────────────────────────
  // 4. Ilova so'raydi: tayyormi?
  // ───────────────────────────────────────────────────────────────────

  /**
   * Holatni qaytaradi; `CONFIRMED` bo'lsa yozuvni DARHOL o'chiradi.
   *
   * O'chirish natijasi (`DEL` 1 qaytardimi) yagona g'olibni aniqlaydi:
   * ikkita parallel poll kelsa, faqat bittasi sessiya oladi.
   *
   * `REJECTED` esa o'chirilmaydi — ilova uni ko'rib, foydalanuvchiga
   * "rad etildi" deb ko'rsatishi kerak. U TTL bilan o'z-o'zidan o'chadi.
   */
  async poll(nonce: string, pollSecret: string): Promise<DeviceAuthPollResult | null> {
    const key = this.key(nonce);
    const existing = await this.load(key);

    if (!existing) return null;

    // Sir mos kelmasa — "topilmadi" deymiz, "sir noto'g'ri" emas. Aks
    // holda javob hujumchiga "nonce to'g'ri, faqat sir kerak" degan
    // ma'lumotni berardi.
    if (!DeviceAuthService.secretMatches(pollSecret, existing.pollSecretHash)) {
      return null;
    }

    if (existing.status !== DeviceAuthStatus.CONFIRMED) {
      return { status: existing.status } as DeviceAuthPollResult;
    }

    if (!existing.user) {
      // CONFIRMED, lekin user yo'q — mantiqan bo'lishi mumkin emas.
      // Yozuvni o'chiramiz: yarim holatdagi so'rov tirik qolmasin.
      await this.redis.del(key);
      return null;
    }

    const deleted = await this.redis.del(key);
    if (deleted !== 1) return null; // Parallel poll ulgurdi.

    return { status: DeviceAuthStatus.CONFIRMED, user: existing.user };
  }

  // ───────────────────────────────────────────────────────────────────

  /**
   * KEEPTTL — muddat UZAYTIRILMAYDI.
   *
   * Hisob so'rov ochilganidan boshlanadi. Aks holda hujumchi har
   * bosqichda TTL'ni yangilab, oynani cheksiz cho'zishi mumkin edi.
   */
  private async write(key: string, payload: StoredRequest): Promise<void> {
    await this.redis.set(key, JSON.stringify(payload), 'KEEPTTL');
  }

  private async load(key: string): Promise<StoredRequest | null> {
    let raw: string | null;

    try {
      raw = await this.redis.get(key);
    } catch (error) {
      // Redis'siz bu oqim UMUMAN ishlay olmaydi — `identity.service.ts`
      // dagi kabi DB'ga tushib ketish varianti yo'q, chunki bu yozuvlar
      // faqat Redis'da yashaydi.
      //
      // Shuning uchun jimgina "topilmadi" qaytarmaymiz: bu
      // foydalanuvchiga "kod eskirdi" deb yolg'on aytardi va u
      // qayta-qayta urinib, hech qachon kira olmasdi. Halol 503
      // esa "keyinroq urinib ko'ring" deydi.
      throw new AppError({
        statusCode: 503,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Kirish xizmati vaqtincha ishlamayapti, birozdan so\'ng urinib ko\'ring',
        internalDetail: `Redis device-auth o'qishda xato: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }

    if (!raw) return null;

    const parsed = storedRequestSchema.safeParse(safeJsonParse(raw));
    return parsed.success ? parsed.data : null;
  }

  /** Doimiy vaqtli taqqoslash — sirni bayt-bayt taxmin qilishning oldini oladi. */
  private static secretMatches(candidate: string, expectedHash: string): boolean {
    const candidateHash = Buffer.from(DeviceAuthService.hash(candidate), 'hex');
    const expected = Buffer.from(expectedHash, 'hex');

    if (candidateHash.length !== expected.length) return false;
    return timingSafeEqual(candidateHash, expected);
  }
}

function safeJsonParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
