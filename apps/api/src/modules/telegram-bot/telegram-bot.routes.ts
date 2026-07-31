import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../config/env';

/** Telegram update'ining bizga kerakli qismi (to'liq sxema emas). */
interface TelegramUpdate {
  message?: {
    chat: { id: number };
    from?: { first_name?: string };
    text?: string;
  };
  /**
   * Bot bilan foydalanuvchi o'rtasidagi a'zolik holati o'zgardi.
   *
   * Telegram buni foydalanuvchi botni BLOKLAGANDA (`kicked`) va
   * blokdan CHIQARGANDA (`member`) yuboradi — biz push yuborib
   * xatoga uchrashimizni kutmasdan.
   */
  my_chat_member?: {
    chat: { id: number };
    new_chat_member?: { status?: string };
  };
}

/**
 * Telegram webhook — bot `/start` buyrug'iga javob beradi va bot
 * bloklangan/ochilganini qayd etadi.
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
 *
 *  MUHIM: `my_chat_member` Telegram'ning STANDART update turlaridan
 *  EMAS — `setWebhook` da `allowed_updates` ichida ochiq so'ralishi
 *  shart, aks holda u umuman kelmaydi. Buni `scripts/telegram-setup.mjs`
 *  qiladi.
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
      const message = update?.message;
      const text = message?.text?.trim();

      if (message && text && (text === '/start' || text.startsWith('/start '))) {
        // Odam botga yozyapti — demak bloklamagan. Ilgari 403 sababli
        // "yeta olmaymiz" deb belgilangan bo'lsa, shu yerda tozalanadi.
        await markReachable(fastify, message.chat.id);

        await fastify.telegramBotService.sendStartMessage(
          message.chat.id,
          message.from?.first_name,
        );
      }

      const membership = update?.my_chat_member;
      if (membership) {
        await handleMembershipChange(
          fastify,
          membership.chat.id,
          membership.new_chat_member?.status,
        );
      }

      // Telegram 200'dan boshqa javobni xato deb biladi va update'ni
      // qayta-qayta yuboradi — shuning uchun har doim 200.
      return reply.send({ ok: true });
    },
  );
}

/**
 * A'zolik holati o'zgardi.
 *
 * `kicked` — foydalanuvchi botni bloklagan; `left` — chatdan chiqqan.
 * Ikkalasida ham push yetib bormaydi. `member` — qaytgan.
 * Boshqa holatlar (kanal/guruh bilan bog'liq) bizga tegishli emas.
 */
async function handleMembershipChange(
  fastify: FastifyInstance,
  chatId: number,
  status: string | undefined,
): Promise<void> {
  if (status === 'kicked' || status === 'left') {
    fastify.log.warn({ chatId, status }, 'Foydalanuvchi botni bloklandi — push yetib bormaydi');
    await safely(fastify, () =>
      fastify.telegramReachabilityService.markUnreachable(
        chatId,
        status === 'kicked' ? 'Foydalanuvchi botni bloklagan' : 'Foydalanuvchi bot chatidan chiqqan',
      ),
    );
    return;
  }

  if (status === 'member') {
    fastify.log.info({ chatId }, 'Foydalanuvchi botni blokdan chiqardi');
    await markReachable(fastify, chatId);
  }
}

async function markReachable(fastify: FastifyInstance, chatId: number): Promise<void> {
  await safely(fastify, () => fastify.telegramReachabilityService.markReachable(chatId));
}

/**
 * Webhook HECH QACHON 200'dan boshqa javob bermasligi kerak — aks holda
 * Telegram update'ni qayta-qayta yuboradi. Shuning uchun DB xatosi shu
 * yerda to'xtaydi.
 */
async function safely(fastify: FastifyInstance, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (error) {
    fastify.log.error({ err: error }, 'Telegram aloqa holatini yozib bo\'lmadi');
  }
}
