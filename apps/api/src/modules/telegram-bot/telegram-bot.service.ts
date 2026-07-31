/**
 * Telegram Bot API bilan ishlash (webhook orqali kelgan `/start` ga javob).
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida servis: Mini App autentifikatsiyasi (`initData`) API'ning
 *  BOSHQA qismi — u foydalanuvchi ilovani OCHGANDAN keyin ishlaydi. Bu
 *  servis esa undan OLDIN: foydalanuvchi botga `/start` yozganda, uni
 *  ilovaga olib boradigan tugmani yuboradi.
 * ══════════════════════════════════════════════════════════════════════
 */

interface InlineKeyboardButton {
  text: string;
  web_app?: { url: string };
}

/** Faqat kerakli qismi — `FastifyBaseLogger` ga bog'lanib qolmaslik uchun. */
export interface TelegramLogger {
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

/**
 * Bitta yuborishning natijasi.
 *
 * `ok` — Telegram qabul qildimi. `unreachable` — undan ham muhimroq
 * savolga javob: bu odamga endi UMUMAN yeta olmaymizmi (bloklagan,
 * hisobini o'chirgan, hech qachon `/start` bosmagan). Tarmoq nosozligi
 * `ok: false` bo'ladi, lekin `unreachable: false` — u o'tkinchi.
 */
export interface TelegramDeliveryResult {
  chatId: number;
  ok: boolean;
  unreachable: boolean;
  errorCode?: number;
  description?: string;
}

interface TelegramBotDeps {
  botToken: string;
  /** "Dostavka qilish" tugmasi ochadigan Mini App manzili (HTTPS). */
  miniAppUrl: string;
  /** Test uchun almashtiriladigan fetch (default — global fetch). */
  fetchFn?: typeof fetch;
  /** Bo'lmasa jurnalga yozilmaydi (testlarda odatiy hol). */
  logger?: TelegramLogger;
  /**
   * Har bir yuborish natijasi shu yerga oqadi — DB'da "bu odam push
   * olmayapti" belgisini qo'yish/olib tashlash uchun. Servisning o'zi
   * Prisma'ni bilmaydi: u faqat Telegram bilan gaplashadi.
   */
  onDeliveryResult?: (result: TelegramDeliveryResult) => void;
}

/** Telegram xato javobining bizga kerakli qismi. */
interface TelegramErrorBody {
  ok?: boolean;
  error_code?: number;
  description?: string;
}

/**
 * Xato "bu odamga boshqa yeta olmaymiz" degani ekanini aniqlaydi.
 *
 * 403 — bot bloklangan yoki foydalanuvchi hisobi o'chirilgan.
 * 400 "chat not found" — odam hech qachon botga `/start` bosmagan;
 *     bot birinchi bo'lib yozolmaydi, bu Telegram qoidasi.
 *
 * Qolgan hamma narsa (429 rate limit, 5xx, tarmoq) — O'TKINCHI, va
 * ularni "bloklagan" deb belgilash yolg'on ogohlantirish bo'lardi.
 */
function isUnreachableError(errorCode: number | undefined, description: string): boolean {
  if (errorCode === 403) return true;
  return errorCode === 400 && description.toLowerCase().includes('chat not found');
}

export class TelegramBotService {
  private readonly apiBase: string;
  private readonly miniAppUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly logger?: TelegramLogger;
  private readonly onDeliveryResult?: (result: TelegramDeliveryResult) => void;

  constructor(deps: TelegramBotDeps) {
    this.apiBase = `https://api.telegram.org/bot${deps.botToken}`;
    this.miniAppUrl = deps.miniAppUrl;
    this.fetchFn = deps.fetchFn ?? fetch;
    this.logger = deps.logger;
    this.onDeliveryResult = deps.onDeliveryResult;
  }

  /**
   * Telegram Bot API metodini chaqiradi. Xato bo'lsa `false` qaytaradi —
   * webhook baribir 200 qaytarishi kerak (aks holda Telegram qayta-qayta
   * yuboradi), shuning uchun bu yerda throw qilmaymiz.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  Lekin JIM ham qolmaydi.
   *
   *  Ilgari bu metod `res.ok` ni qaytarib, javob tanasini o'qimasdan
   *  tashlab yuborardi. Natijada "do'konchi botni bloklagan" bilan
   *  "internet uzilib qoldi" bir xil ko'rinardi: ikkalasi ham `false`,
   *  ikkalasi ham izsiz. Endi Telegram'ning `error_code` va
   *  `description` i jurnalga tushadi va `onDeliveryResult` orqali
   *  yuqoriga uzatiladi.
   * ══════════════════════════════════════════════════════════════════════
   */
  private async call(method: string, chatId: number, payload: unknown): Promise<boolean> {
    try {
      const res = await this.fetchFn(`${this.apiBase}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        this.report({ chatId, ok: true, unreachable: false });
        return true;
      }

      // Telegram xatoni JSON tanada beradi. U buzuq bo'lsa ham oqim
      // to'xtamasligi kerak — status kodining o'zi ham ma'lumot.
      let body: TelegramErrorBody = {};
      try {
        body = (await res.json()) as TelegramErrorBody;
      } catch {
        body = {};
      }

      const errorCode = body.error_code ?? res.status;
      const description = body.description ?? `HTTP ${res.status}`;
      const unreachable = isUnreachableError(errorCode, description);

      this.logger?.warn(
        { method, chatId, errorCode, description, unreachable },
        unreachable
          ? 'Telegram push yetib bormadi — foydalanuvchi botni bloklagan yoki /start bosmagan'
          : 'Telegram push yuborilmadi (o\'tkinchi xato)',
      );

      this.report({ chatId, ok: false, unreachable, errorCode, description });
      return false;
    } catch (error) {
      // Tarmoq darajasidagi nosozlik — Telegram javob ham bermadi.
      // Bu HECH QACHON "bloklagan" degani emas.
      this.logger?.error({ err: error, method, chatId }, 'Telegram API ga ulanib bo\'lmadi');
      this.report({ chatId, ok: false, unreachable: false, description: 'network' });
      return false;
    }
  }

  /** Kuzatuvchi yiqilsa ham xabar yuborish oqimi buzilmasligi kerak. */
  private report(result: TelegramDeliveryResult): void {
    if (!this.onDeliveryResult) return;
    try {
      this.onDeliveryResult(result);
    } catch (error) {
      this.logger?.error({ err: error }, 'Telegram yetkazish natijasini qayd etib bo\'lmadi');
    }
  }

  /**
   * `/start` ga javob: qisqacha tanishtiruv + Mini App'ni ochadigan
   * "Dostavka qilish" tugmasi.
   */
  async sendStartMessage(chatId: number, firstName?: string): Promise<boolean> {
    const salom = firstName ? `Assalomu alaykum, ${firstName}!` : 'Assalomu alaykum!';

    const text =
      `${salom}\n\n` +
      '🛵 *Qo‘rg‘on Dostavka* — mahallangizdagi do‘konlardan tez va qulay ' +
      'yetkazib berish xizmati.\n\n' +
      'Buyurtma berish uchun pastdagi tugmani bosing 👇';

    const button: InlineKeyboardButton = {
      text: '🛒 Dostavka qilish',
      web_app: { url: this.miniAppUrl },
    };

    return this.call('sendMessage', chatId, {
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: [[button]] },
    });
  }

  /**
   * Oddiy matnli xabar — real-time hodisalar uchun (yangi buyurtma,
   * yangi taklif).
   *
   * Mini App ochiq bo'lmasa, undagi WebSocket va Web Audio ovozi
   * ishlamaydi — foydalanuvchi hech narsa bilmay qoladi. Telegram'ning
   * o'z push bildirishnomasi va ovozi esa ilova yopiq bo'lsa ham
   * yetib boradi, shuning uchun real-time hodisalar bu yerdan
   * DUBLIKAT qilinadi.
   */
  async sendMessage(chatId: number, text: string): Promise<boolean> {
    return this.call('sendMessage', chatId, { chat_id: chatId, text });
  }
}
