import { validate } from '@telegram-apps/init-data-node';
import { z } from 'zod';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * `user` maydonining shakli.
 *
 * Kutubxona `parse` natijasida indeks imzosi bor (`[key: string]:
 * unknown`), shuning uchun maydonlar `unknown` bo'lib chiqadi.
 * Bundan tashqari kutubxona SHAKLNI tekshirmaydi — u imzoni
 * tekshiradi.
 *
 * Bu kriptografiya emas, oddiy kirish validatsiyasi — zod loyihada
 * allaqachon shu maqsadda ishlatiladi. Imzo tasdiqlangan bo'lsa ham
 * shakl tekshiriladi: Telegram maydon qo'shsa yoki turini
 * o'zgartirsa, bazaga kutilmagan qiymat tushmasin.
 */
const telegramUserSchema = z.object({
  id: z.number().int().positive(),
  first_name: z.string().min(1).max(128),
  last_name: z.string().max(128).optional(),
  username: z.string().max(64).optional(),
  language_code: z.string().max(8).optional(),
  is_bot: z.boolean().optional(),
  is_premium: z.boolean().optional(),
  photo_url: z.string().url().optional(),
});

/**
 * Telegram WebApp initData tekshiruvi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega kutubxona, o'z implementatsiyasi emas
 *
 *  Ilgari bu yerda HMAC hisobi, check-string qurish, doimiy vaqtli
 *  taqqoslash va JSON parse — hammasi qo'lda yozilgan edi (200 qator).
 *  Ishlagan, lekin bu imzo tekshiruvi: bir joyda qilingan xato butun
 *  autentifikatsiyani ochib yuboradi va u jimgina yashaydi.
 *
 *  `@telegram-apps/init-data-node` — Telegram Mini Apps ekotizimining
 *  asosiy TypeScript kutubxonasi. U spetsifikatsiya o'zgarganda
 *  yangilanadi; qo'lda yozilgan kod esa jimgina eskirardi.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Client ko'radigan YAGONA xabar — barcha tekshiruv bosqichlari uchun
 * bir xil.
 *
 * Imzo noto'g'ri, muddat o'tgan, user maydoni yo'q — hammasi bir xil
 * javob beradi. Aks holda hujumchi javoblar farqidan tekshiruvning
 * qaysi bosqichigacha yetganini bilib, qalbakilashtirishni
 * bosqichma-bosqich sozlab olishi mumkin edi.
 *
 * Kutubxona xato TURLARINI ajratadi (`SignatureInvalidError`,
 * `ExpiredError` va h.k.) — ular `internalDetail` ga tushadi va
 * faqat server jurnalida qoladi.
 */
const TELEGRAM_AUTH_FAILED_MESSAGE = 'Telegram ma\'lumotlarini tasdiqlab bo\'lmadi';

/** Ilova ishlatadigan user maydonlari (Telegram'ning snake_case shakli). */
export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_bot?: boolean;
  is_premium?: boolean;
  photo_url?: string;
}

export interface VerifiedInitData {
  user: TelegramUser;
  authDate: Date;
  queryId?: string;
  /** Deep-link parametri: invite code shu orqali kelishi mumkin (`?startapp=CODE`). */
  startParam?: string;
}

export interface TelegramVerifyOptions {
  botToken: string;
  maxAgeSeconds: number;
}

export class TelegramVerifyService {
  private readonly botToken: string;
  private readonly maxAgeSeconds: number;

  constructor(options: TelegramVerifyOptions) {
    this.botToken = options.botToken;
    this.maxAgeSeconds = options.maxAgeSeconds;
  }

  verify(initData: string): VerifiedInitData {
    // 1. Imzo va muddat. Kutubxona check-string qurish, HMAC va
    //    doimiy vaqtli taqqoslashni o'zi bajaradi.
    try {
      validate(initData, this.botToken, { expiresIn: this.maxAgeSeconds });
    } catch (err) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `initData tekshiruvi muvaffaqiyatsiz: ${err instanceof Error ? err.message : String(err)}`,
        TELEGRAM_AUTH_FAILED_MESSAGE,
      );
    }

    // 2. Endi — va faqat endi — mazmunni o'qiymiz. Tartib muhim:
    //    imzo tasdiqlanmagan ma'lumotni o'qish, uni qisman bo'lsa ham
    //    ishonchli deb bilishning boshlanishi bo'lardi.
    //
    //    Kutubxonaning `parse` funksiyasi ATAYLAB ishlatilmaydi: u
    //    `signature` maydonini MAJBURIY talab qiladi (Telegram uni
    //    keyinroq, uchinchi tomon tekshiruvi uchun qo'shgan). Bu
    //    maydonsiz initData — masalan eski klientdan kelgani — parse
    //    bosqichida yiqilardi, garchi imzosi to'g'ri bo'lsa ham.
    //
    //    Query string'dan maydon o'qish oddiy ish va kutubxona talab
    //    qilmaydi; kriptografiya esa yuqorida, `validate` ichida.
    const params = new URLSearchParams(initData);

    const userRaw = params.get('user');
    if (!userRaw) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        'initData ichida user yo\'q',
        TELEGRAM_AUTH_FAILED_MESSAGE,
      );
    }

    let userJson: unknown;
    try {
      userJson = JSON.parse(userRaw);
    } catch {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        'user maydonini JSON sifatida o\'qib bo\'lmadi',
        TELEGRAM_AUTH_FAILED_MESSAGE,
      );
    }

    const parsed = telegramUserSchema.safeParse(userJson);

    if (!parsed.success) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `user maydoni kutilgan shaklga mos emas: ${parsed.error.message}`,
        TELEGRAM_AUTH_FAILED_MESSAGE,
      );
    }

    const user = parsed.data;

    // Botlar Mini App'ga kira olmaydi. Bu ILOVANING qoidasi, Telegram
    // spetsifikatsiyasiniki emas — shuning uchun kutubxonada yo'q.
    if (user.is_bot) {
      throw AppError.forbidden(
        ErrorCode.FORBIDDEN,
        'Bot akkauntlari qo\'llab-quvvatlanmaydi',
      );
    }

    // `auth_date` mavjudligi, formati va ESKIRGANLIGINI `validate`
    // allaqachon tekshirgan.
    const authDateSeconds = Number(params.get('auth_date'));

    // Kelajakdan kelgan `auth_date` — kutubxona buni TEKSHIRMAYDI, u
    // faqat eskirganini rad etadi. Odatda bu server soati orqada
    // qolganini bildiradi; 60 soniya tolerantlik shuning uchun.
    // Undan kattasi esa sozlama xatosi va uni jimgina o'tkazib
    // yuborish sessiya muddatini buzadi.
    const ageSeconds = Math.floor(Date.now() / 1000) - authDateSeconds;

    if (ageSeconds < -60) {
      throw AppError.unauthenticated(
        ErrorCode.INVALID_CREDENTIALS,
        `auth_date kelajakdan (${-ageSeconds}s)`,
        TELEGRAM_AUTH_FAILED_MESSAGE,
      );
    }

    return {
      user,
      authDate: new Date(authDateSeconds * 1000),
      queryId: params.get('query_id') ?? undefined,
      startParam: params.get('start_param') ?? undefined,
    };
  }
}
