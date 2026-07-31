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
   */
  private async call(method: string, payload: unknown): Promise<boolean> {
    try {
      const res = await this.fetchFn(`${this.apiBase}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch {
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

  /**
   * Shoshilinch notification (Yangi buyurtma, kuryer taklifi, eslatma) —
   * do'konchi/kuryer ilova yopib qo'yilganda ham 1-teginish bilan
   * Mini App'ni ochishi uchun Inline WebApp tugmasi bilan yuboriladi.
   */
  async sendOrderAlert(
    chatId: number,
    text: string,
    buttonText = '🚨 Buyurtmani ochish',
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
    });
  }

  /**
   * OVOZLI SIGNAL NOTIFICATION (Audio Alert) — Mini App yopiq bo'lganda ham.
   *
   * Telegram Bot `sendAudio` orqali chime.mp3 signalini hamda Inline WebApp
   * tugmasini birga yuboradi. Foydalanuvchi Telegram'da audio xabarnoma va
   * chalinuvchi signal oladi.
   */
  async sendOrderAudioAlert(
    chatId: number,
    text: string,
    buttonText = '🚨 BUYURTMANI OCHISH',
    audioPath = '/order-announce-chime.mp3',
  ): Promise<boolean> {
    const button: InlineKeyboardButton = {
      text: buttonText,
      web_app: { url: this.miniAppUrl },
    };

    const baseUrl = this.miniAppUrl.replace(/\/$/, '');
    const audioUrl = audioPath.startsWith('http') ? audioPath : `${baseUrl}${audioPath}`;

    if (audioUrl.startsWith('https://')) {
      const sentAudio = await this.call('sendAudio', {
        chat_id: chatId,
        audio: audioUrl,
        caption: text,
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: [[button]] },
      });
      if (sentAudio) return true;
    }

    return this.sendOrderAlert(chatId, text, buttonText);
  }
}
