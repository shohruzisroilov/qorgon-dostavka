import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../config/env';
import {
  DEVICE_AUTH_START_PREFIX,
  DEVICE_AUTH_CONFIRM_PREFIX,
  DEVICE_AUTH_REJECT_PREFIX,
} from '../auth/device-auth.service';

/**
 * Telegram update'ining bizga kerakli qismi (to'liq sxema emas).
 *
 * `from` — Telegram tomonidan tasdiqlangan yuboruvchi. Webhook
 * `secret_token` bilan himoyalangani uchun bu maydonni
 * qalbakilashtirib bo'lmaydi va qurilma logini aynan shunga tayanadi.
 */
interface TelegramSender {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

interface TelegramUpdate {
  message?: {
    chat: { id: number; type?: string };
    from?: TelegramSender;
    text?: string;
  };
  callback_query?: {
    id: string;
    from: TelegramSender;
    message?: { chat: { id: number }; message_id: number };
    data?: string;
  };
}

type TelegramMessage = NonNullable<TelegramUpdate['message']>;
type TelegramCallbackQuery = NonNullable<TelegramUpdate['callback_query']>;

/**
 * `/start auth_<nonce>` — qurilma logini so'rovini foydalanuvchiga bog'laydi.
 *
 * Bu bosqichda sessiya BERILMAYDI — bot tasdiqlash savolini yuboradi.
 * Nega aynan shunday: `device-auth.service.ts` →
 * `markAwaitingConfirmation` izohida.
 */
async function handleDeviceAuthStart(
  fastify: FastifyInstance,
  message: TelegramMessage,
  nonce: string,
): Promise<void> {
  const from = message.from;

  // Faqat shaxsiy chat. Guruhda bot `/start` parametrini olmaydi, lekin
  // himoyani kirish nuqtasida qo'yamiz: tasdiqlash savoli ham shu
  // chatga ketadi va u begonalarga ko'rinmasligi kerak.
  if (message.chat.type && message.chat.type !== 'private') return;

  if (!from || !from.first_name || from.is_bot) {
    fastify.log.warn(
      { chatId: message.chat.id },
      'Qurilma logini: yuboruvchi yaroqsiz (bot yoki ismsiz)',
    );
    return;
  }

  const result = await fastify.deviceAuthService.markAwaitingConfirmation(nonce, {
    id: from.id,
    first_name: from.first_name,
    last_name: from.last_name,
    username: from.username,
    language_code: from.language_code,
  });

  // So'rov eskirgan yoki allaqachon javob berilgan. Foydalanuvchiga
  // aytamiz — aks holda u ilovada cheksiz kutib o'tirardi.
  //
  // Oshkoralik bu yerda xavfsiz: xabar `/start` yuborgan odamga boradi
  // va unda hech qanday sir yo'q.
  if (result !== 'ok') {
    await fastify.telegramBotService.sendDeviceAuthExpired(message.chat.id);
    return;
  }

  await fastify.telegramBotService.sendDeviceAuthPrompt(
    message.chat.id,
    nonce,
    DEVICE_AUTH_CONFIRM_PREFIX,
    DEVICE_AUTH_REJECT_PREFIX,
  );
}

/**
 * "Ha, bu men" / "Bu men emas" tugmasi bosildi.
 *
 * Sessiya AYNAN SHU YERDA ochilishga ruxsat oladi (yoki butunlay
 * yopiladi). Tugmani bosgan odam `/start` yuborgan odam bilan bir xil
 * ekani `deviceAuthService.resolve` ichida tekshiriladi.
 */
async function handleDeviceAuthDecision(
  fastify: FastifyInstance,
  query: TelegramCallbackQuery,
): Promise<void> {
  const data = query.data ?? '';
  const confirming = data.startsWith(DEVICE_AUTH_CONFIRM_PREFIX);

  const nonce = confirming
    ? data.slice(DEVICE_AUTH_CONFIRM_PREFIX.length)
    : data.slice(DEVICE_AUTH_REJECT_PREFIX.length);

  if (query.from.is_bot) return;

  const result = await fastify.deviceAuthService.resolve(
    nonce,
    query.from.id,
    confirming ? 'confirm' : 'reject',
  );

  if (result !== 'ok') {
    // `wrong-user` va `gone` uchun bir xil javob: tugmani bosgan odamga
    // so'rov kimniki ekanini bildirmaymiz.
    await fastify.telegramBotService.answerCallback(
      query.id,
      'So\'rov eskirgan yoki allaqachon javob berilgan',
    );
    return;
  }

  await fastify.telegramBotService.answerCallback(
    query.id,
    confirming ? 'Tasdiqlandi ✅' : 'Rad etildi ❌',
  );

  // Savol matnini natija bilan almashtiramiz va tugmalarni olib
  // tashlaymiz — takroriy bosishning oldini oladi.
  if (query.message) {
    await fastify.telegramBotService.finishDeviceAuthPrompt(
      query.message.chat.id,
      query.message.message_id,
      confirming ? 'confirmed' : 'rejected',
    );
  }
}

/**
 * Telegram webhook — bot `/start` buyrug'i va inline tugmalarga javob beradi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu endpoint OCHIQ (autentifikatsiyasiz): so'rovni Telegram serveri
 *  yuboradi, foydalanuvchi emas. Uni himoyalash uchun `setWebhook` da
 *  o'rnatilgan `secret_token` ishlatiladi — Telegram uni har so'rovda
 *  `X-Telegram-Bot-Api-Secret-Token` sarlavhasida qaytaradi. Sir mos
 *  kelmasa — 403.
 *
 *  Route faqat `TELEGRAM_WEBHOOK_SECRET` o'rnatilgan bo'lsa ro'yxatga
 *  olinadi (app.ts). Ya'ni sirsiz ochiq webhook hech qachon bo'lmaydi.
 *
 *  DIQQAT: qurilma logini shu himoyaga TAYANADI. Sir oshkor bo'lsa,
 *  hujumchi ixtiyoriy `from.id` bilan update yasab, istalgan hisobga
 *  kira olardi.
 * ══════════════════════════════════════════════════════════════════════
 */
export async function telegramBotRoutes(fastify: FastifyInstance): Promise<void> {
  const secret = loadEnv().TELEGRAM_WEBHOOK_SECRET;

  fastify.post(
    '/telegram/webhook',
    {
      // Telegram barcha update'larni o'z serverlaridan yuboradi — global
      // rate limit (IP bo'yicha) ularni bloklab qo'ymasligi uchun o'chirilgan.
      config: { rateLimit: false },
    },
    async (request, reply) => {
      const provided = request.headers['x-telegram-bot-api-secret-token'];
      if (!secret || provided !== secret) {
        return reply.code(403).send({ ok: false });
      }

      const update = request.body as TelegramUpdate;

      // ── Inline tugma ────────────────────────────────────────────
      const query = update?.callback_query;
      const data = query?.data;

      if (
        query &&
        data &&
        (data.startsWith(DEVICE_AUTH_CONFIRM_PREFIX) || data.startsWith(DEVICE_AUTH_REJECT_PREFIX))
      ) {
        await handleDeviceAuthDecision(fastify, query);
        return reply.send({ ok: true });
      }

      // ── /start ──────────────────────────────────────────────────
      const message = update?.message;
      const text = message?.text?.trim();

      if (message && text && (text === '/start' || text.startsWith('/start '))) {
        // `/start` dan keyingi qism — deep-link parametri (bo'lsa).
        const payload = text.slice('/start'.length).trim();

        if (payload.startsWith(DEVICE_AUTH_START_PREFIX)) {
          await handleDeviceAuthStart(
            fastify,
            message,
            payload.slice(DEVICE_AUTH_START_PREFIX.length),
          );
        } else {
          await fastify.telegramBotService.sendStartMessage(
            message.chat.id,
            message.from?.first_name,
          );
        }
      }

      // Telegram 200'dan boshqa javobni xato deb biladi va update'ni
      // qayta-qayta yuboradi — shuning uchun har doim 200.
      return reply.send({ ok: true });
    },
  );
}
