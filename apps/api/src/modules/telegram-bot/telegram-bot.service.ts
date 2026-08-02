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
  /** Telegram chegarasi — 64 bayt. */
  callback_data?: string;
}

interface TelegramBotDeps {
  botToken: string;
  /** "Dostavka qilish" tugmasi ochadigan Mini App manzili (HTTPS). */
  miniAppUrl: string;
  /** Test uchun almashtiriladigan fetch (default — global fetch). */
  fetchFn?: typeof fetch;
}

export class TelegramBotService {
  private readonly apiBase: string;
  private readonly miniAppUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(deps: TelegramBotDeps) {
    this.apiBase = `https://api.telegram.org/bot${deps.botToken}`;
    this.miniAppUrl = deps.miniAppUrl;
    this.fetchFn = deps.fetchFn ?? fetch;
  }

  /**
   * Telegram Bot API metodini chaqiradi. Xato bo'lsa `false` qaytaradi —
   * webhook baribir 200 qaytarishi kerak (aks holda Telegram qayta-qayta
   * yuboradi), shuning uchun bu yerda throw qilmaymiz.
   *
   * ══════════════════════════════════════════════════════════════════════
   *  XATO SABABI LOG'GA YOZILADI.
   *
   *  Eng ko'p uchraydigan holat: foydalanuvchi botga hech qachon
   *  `/start` bosmagan — Telegram unga xabar yubortirmaydi va `403`
   *  qaytaradi ("bot was blocked by the user" yoki "chat not found").
   *
   *  Ilgari bu jimgina `false` bo'lardi va chaqiruvchi uni ham
   *  tekshirmasdi. Natijada "Mini App yopiq bo'lsa bildirishnoma
   *  kelmayapti" degan muammoning sababi hech qayerda ko'rinmasdi.
   * ══════════════════════════════════════════════════════════════════════
   */
  private async call(method: string, payload: unknown): Promise<boolean> {
    try {
      const res = await this.fetchFn(`${this.apiBase}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        // Sabab javob tanasida (`description`), HTTP kodida emas.
        let description = res.statusText;
        try {
          const body = (await res.json()) as { description?: string };
          description = body.description ?? description;
        } catch {
          // Tana JSON emas — statusText bilan cheklanamiz.
        }

        console.warn(`[TelegramBot] ${method} rad etildi: ${description}`);
        return false;
      }

      return true;
    } catch (error) {
      console.warn(`[TelegramBot] ${method} yuborilmadi:`, error);
      return false;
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

    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: [[button]] },
    });
  }

  /**
   * Oddiy matnli xabar — real-time hodisalar uchun.
   */
  async sendMessage(chatId: number, text: string): Promise<boolean> {
    return this.call('sendMessage', { chat_id: chatId, text });
  }

  // ═════════════════════════════════════════════════════════════════
  // Qurilma logini (`device-auth.service.ts`)
  //
  // Quyidagi xabarlarda `parse_mode` ATAYLAB berilmagan: Telegram
  // ismida `_` yoki `*` bo'lishi mumkin va Markdown rejimida bunday
  // xabar umuman yuborilmasdi ("can't parse entities"). Ya'ni ism
  // qanday bo'lishiga qarab login goh ishlab, goh ishlamay qolardi —
  // takrorlanishi qiyin xato.
  // ═════════════════════════════════════════════════════════════════

  /**
   * Kirish so'rovini TASDIQLASH savoli.
   *
   * Matn ataylab ogohlantiruvchi: foydalanuvchi "bonus" yoki boshqa
   * bahona bilan yuborilgan havolani bosgan bo'lsa, aynan shu yerda
   * to'xtashi kerak. Shuning uchun "nima bo'layotgani" birinchi
   * qatorda va rad etish varianti tasdiqlash bilan teng ko'rinadi.
   */
  async sendDeviceAuthPrompt(
    chatId: number,
    nonce: string,
    confirmPrefix: string,
    rejectPrefix: string,
  ): Promise<boolean> {
    const text =
      '🔐 Kirish so\'rovi\n\n' +
      'Qandaydir qurilma Qo\'rg\'on Dostavka ilovasiga SIZNING hisobingiz ' +
      'bilan kirmoqchi.\n\n' +
      '• Ilovani hozir o\'zingiz ochgan bo\'lsangiz — "Ha, bu men".\n' +
      '• Ochmagan bo\'lsangiz — "Bu men emas". Havolani kimdir sizga ' +
      'yuborgan bo\'lishi mumkin.';

    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      reply_markup: {
        inline_keyboard: [
          [{ text: '✅ Ha, bu men', callback_data: `${confirmPrefix}${nonce}` }],
          [{ text: '❌ Bu men emas', callback_data: `${rejectPrefix}${nonce}` }],
        ] satisfies InlineKeyboardButton[][],
      },
    });
  }

  /** So'rov eskirgan yoki allaqachon javob berilgan. */
  async sendDeviceAuthExpired(chatId: number): Promise<boolean> {
    return this.call('sendMessage', {
      chat_id: chatId,
      text:
        'Kirish so\'rovi eskirgan yoki allaqachon ishlatilgan ⌛\n\n' +
        'Ilovada "Telegram orqali kirish" tugmasini qaytadan bosing.',
    });
  }

  /**
   * Tugma bosilgach savol matnini natija bilan almashtiradi.
   *
   * Bu shunchaki chiroyli emas — tugmalarni OLIB TASHLAYDI. Aks holda
   * xabar chatda tugmalari bilan qolib, foydalanuvchi keyinroq yana
   * bosib, "nega ishlamayapti" degan savolga tushardi.
   */
  async finishDeviceAuthPrompt(
    chatId: number,
    messageId: number,
    outcome: 'confirmed' | 'rejected',
  ): Promise<boolean> {
    const text =
      outcome === 'confirmed'
        ? '✅ Kirish tasdiqlandi\n\nIlovaga qayting — u o\'zi davom etadi.'
        : '❌ Kirish rad etildi\n\nHech qanday sessiya berilmadi. Bu havolani ' +
          'siz so\'ramagan bo\'lsangiz, uni yuborgan odamga ishonmang.';

    return this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      reply_markup: { inline_keyboard: [] },
    });
  }

  /**
   * Tugma bosilganini Telegram'ga bildiradi.
   *
   * Chaqirilmasa, tugmada aylanuvchi indikator ~30 soniya osilib
   * qoladi va foydalanuvchi bosish o'tmadi deb o'ylaydi.
   */
  async answerCallback(callbackQueryId: string, text?: string): Promise<boolean> {
    return this.call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      text,
    });
  }

  /**
   * Shoshilinch notification (Yangi buyurtma, kuryer taklifi, eslatma) —
   * do'konchi/kuryer ilova yopib qo'yilganda ham 1-teginish bilan
   * Mini App'ni ochishi uchun Inline WebApp tugmasi bilan yuboriladi.
   */
  async sendOrderAlert(
    chatId: number,
    text: string,
    buttonText = '🚨 Buyurtmani ochish',
    silent = false,
  ): Promise<boolean> {
    const button: InlineKeyboardButton = {
      text: buttonText,
      web_app: { url: this.miniAppUrl },
    };

    return this.call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: [[button]] },
      // Jim xabar: chatga tushadi, lekin telefon ovoz chiqarmaydi.
      // Bekor qilish yoki muddat tugashi javob talab qilmaydi.
      disable_notification: silent,
    });
  }

  /**
   * Telegram notification — audio fayl biriktirilmaydi (chat to'lishining oldini olish uchun).
   * Push notification va inline WebApp tugmasi bilan yuboriladi.
   */
  async sendOrderAudioAlert(
    chatId: number,
    text: string,
    buttonText = '🚨 BUYURTMANI OCHISH',
    silent = false,
  ): Promise<boolean> {
    return this.sendOrderAlert(chatId, text, buttonText, silent);
  }
}
