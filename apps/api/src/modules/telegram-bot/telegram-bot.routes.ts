import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../config/env';

/** Telegram update'ining bizga kerakli qismi (to'liq sxema emas). */
interface TelegramUpdate {
  message?: {
    chat: { id: number };
    from?: { first_name?: string };
    text?: string;
  };
}

/**
 * Telegram webhook — bot `/start` buyrug'iga javob beradi.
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

      const message = (request.body as TelegramUpdate)?.message;
      const text = message?.text?.trim();

      if (message && text && (text === '/start' || text.startsWith('/start '))) {
        await fastify.telegramBotService.sendStartMessage(
          message.chat.id,
          message.from?.first_name,
        );
      }

      // Telegram 200'dan boshqa javobni xato deb biladi va update'ni
      // qayta-qayta yuboradi — shuning uchun har doim 200.
      return reply.send({ ok: true });
    },
  );
}
