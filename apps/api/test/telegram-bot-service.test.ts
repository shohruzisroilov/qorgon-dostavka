import { describe, it, expect, vi } from 'vitest';
import {
  TelegramBotService,
  type TelegramDeliveryResult,
} from '../src/modules/telegram-bot/telegram-bot.service';

/**
 * Telegram yuborish natijasini TASNIFLASH.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Ilgari servis `res.ok` ni qaytarib, javob tanasini umuman o'qimasdi.
 *  Natijada ikki butunlay boshqa holat bir xil ko'rinardi:
 *
 *    "do'konchi botni bloklagan"  → push HECH QACHON yetib bormaydi;
 *    "internet bir soniya uzildi" → keyingi urinishda yetib boradi.
 *
 *  Birinchisi odamga telefon qilishni talab qiladi, ikkinchisi — hech
 *  narsani. Ikkalasini ham `false` deb qaytarish do'konchining
 *  buyurtmadan behabar qolishini KO'RINMAS qilardi.
 *
 *  Shuning uchun bu yerda mahkamlanadigan narsa — chegaraning aynan
 *  qayerdaligi: qaysi xato "bu odamga boshqa yeta olmaymiz" degani,
 *  qaysi biri "keyinroq yana urinamiz" degani.
 * ══════════════════════════════════════════════════════════════════════
 */

/** Telegram xato javobini taqlid qiladi. */
function errorResponse(errorCode: number, description: string): Response {
  return {
    ok: false,
    status: errorCode,
    json: async () => ({ ok: false, error_code: errorCode, description }),
  } as unknown as Response;
}

const okResponse = { ok: true, status: 200, json: async () => ({ ok: true }) } as unknown as Response;

function buildService(fetchImpl: typeof fetch) {
  const results: TelegramDeliveryResult[] = [];
  const logger = { warn: vi.fn(), error: vi.fn() };

  const service = new TelegramBotService({
    botToken: 'test-token',
    miniAppUrl: 'https://example.test',
    fetchFn: fetchImpl,
    logger,
    onDeliveryResult: (r) => results.push(r),
  });

  return { service, results, logger };
}

describe('TelegramBotService — yetkazish natijasini tasniflash', () => {
  it('403 — foydalanuvchi botni bloklagan: YETIB BORMAYDI deb belgilanadi', async () => {
    const fetchFn = vi.fn(async () =>
      errorResponse(403, 'Forbidden: bot was blocked by the user'),
    ) as unknown as typeof fetch;
    const { service, results, logger } = buildService(fetchFn);

    const sent = await service.sendMessage(555, 'Yangi buyurtma');

    expect(sent).toBe(false);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      chatId: 555,
      ok: false,
      unreachable: true,
      errorCode: 403,
    });
    // Sabab jurnalga tushishi shart — aks holda "nega push kelmadi"
    // degan savolga javob yana yo'qoladi.
    expect(logger.warn).toHaveBeenCalled();
  });

  it('400 "chat not found" — odam hech qachon /start bosmagan: YETIB BORMAYDI', async () => {
    const fetchFn = vi.fn(async () =>
      errorResponse(400, 'Bad Request: chat not found'),
    ) as unknown as typeof fetch;
    const { service, results } = buildService(fetchFn);

    await service.sendMessage(777, 'Yangi buyurtma');

    expect(results[0]).toMatchObject({ chatId: 777, unreachable: true, errorCode: 400 });
  });

  it('429 rate limit — O\'TKINCHI: "bloklagan" deb belgilanmaydi', async () => {
    // Bu eng muhim salbiy holat: rate limit'ni blok deb hisoblasak,
    // band paytda butun do'konlar ro'yxati "aloqasiz" bo'lib chiqardi
    // va admin yo'q muammoni quvib yurardi.
    const fetchFn = vi.fn(async () =>
      errorResponse(429, 'Too Many Requests: retry after 5'),
    ) as unknown as typeof fetch;
    const { service, results } = buildService(fetchFn);

    await service.sendMessage(888, 'Yangi buyurtma');

    expect(results[0]).toMatchObject({ ok: false, unreachable: false, errorCode: 429 });
  });

  it('tarmoq uzilishi ham o\'tkinchi deb qaraladi', async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error('ECONNRESET');
    }) as unknown as typeof fetch;
    const { service, results, logger } = buildService(fetchFn);

    const sent = await service.sendMessage(999, 'Yangi buyurtma');

    expect(sent).toBe(false);
    expect(results[0]).toMatchObject({ ok: false, unreachable: false });
    expect(logger.error).toHaveBeenCalled();
  });

  it('muvaffaqiyat — aloqa joyida deb xabar beradi', async () => {
    const fetchFn = vi.fn(async () => okResponse) as unknown as typeof fetch;
    const { service, results, logger } = buildService(fetchFn);

    const sent = await service.sendMessage(111, 'Yangi buyurtma');

    expect(sent).toBe(true);
    expect(results[0]).toMatchObject({ chatId: 111, ok: true, unreachable: false });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('kuzatuvchi yiqilsa ham xabar yuborish oqimi buzilmaydi', async () => {
    // `onDeliveryResult` DB'ga yozadi — u yiqilgani uchun buyurtma
    // bildirishnomasi yo'qolib ketmasligi kerak.
    const fetchFn = vi.fn(async () => okResponse) as unknown as typeof fetch;
    const service = new TelegramBotService({
      botToken: 't',
      miniAppUrl: 'https://example.test',
      fetchFn,
      logger: { warn: vi.fn(), error: vi.fn() },
      onDeliveryResult: () => {
        throw new Error('DB yiqildi');
      },
    });

    await expect(service.sendMessage(222, 'salom')).resolves.toBe(true);
  });

  it('javob tanasi buzuq bo\'lsa ham HTTP status bo\'yicha tasniflaydi', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: false,
      status: 403,
      json: async () => {
        throw new Error('not json');
      },
    })) as unknown as typeof fetch;
    const { service, results } = buildService(fetchFn);

    await service.sendMessage(333, 'salom');

    expect(results[0]).toMatchObject({ unreachable: true, errorCode: 403 });
  });
});
