import { describe, it, expect, beforeEach } from 'vitest';
import type { Redis } from 'ioredis';
import { DeviceAuthStatus } from '@qorgon/types';
import {
  DeviceAuthService,
  DEVICE_AUTH_START_PREFIX,
} from '../src/modules/auth/device-auth.service';
import type { TelegramUser } from '../src/modules/auth/telegram-verify.service';

/**
 * Xotiradagi soxta Redis.
 *
 * Faqat servis ishlatadigan to'rtta amal: `get`, `set` (`EX` va
 * `KEEPTTL` shakllari), `del`. TTL alohida saqlanadi — `KEEPTTL`
 * haqiqatan muddatni saqlab qolayotganini tekshirish uchun (bu
 * xavfsizlik xossasi, qulaylik emas).
 */
class FakeRedis {
  private store = new Map<string, string>();
  private ttls = new Map<string, number>();

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async set(key: string, value: string, ...args: unknown[]): Promise<'OK'> {
    this.store.set(key, value);

    if (args[0] === 'EX' && typeof args[1] === 'number') {
      this.ttls.set(key, args[1]);
    }
    // 'KEEPTTL' — TTL'ga TEGILMAYDI (aynan shuni tekshiramiz).

    return 'OK';
  }

  async del(key: string): Promise<number> {
    this.ttls.delete(key);
    return this.store.delete(key) ? 1 : 0;
  }

  /** Test uchun: muddati o'tganini simulyatsiya qiladi. */
  expireAll(): void {
    this.store.clear();
    this.ttls.clear();
  }

  ttlOf(key: string): number | undefined {
    return this.ttls.get(key);
  }

  keys(): string[] {
    return [...this.store.keys()];
  }
}

const BOT_USERNAME = 'qorgon_dostavka_bot';
const TTL = 180;

const user: TelegramUser = {
  id: 111222333,
  first_name: 'Shohruz',
  username: 'shohruz',
};

/** Boshqa Telegram hisobi — "tugmani begona bosdi" holati uchun. */
const otherUser: TelegramUser = {
  id: 999888777,
  first_name: 'Begona',
};

let redis: FakeRedis;
let service: DeviceAuthService;

beforeEach(() => {
  redis = new FakeRedis();
  service = new DeviceAuthService(redis as unknown as Redis, {
    botUsername: BOT_USERNAME,
    ttlSeconds: TTL,
  });
});

describe('DeviceAuthService — so\'rov ochish', () => {
  it('nonce va pollSecret BOSHQA-BOSHQA qiymatlar', async () => {
    const started = await service.start();

    // Bir xil bo'lsa, ikkita sir bo'lishining butun ma'nosi yo'qolardi:
    // deep-link'ni ko'rgan odam pollSecret'ni ham bilib olardi.
    expect(started.nonce).not.toBe(started.pollSecret);
  });

  it('deep-link Telegram `/start` parametri chegarasiga sig\'adi', async () => {
    const started = await service.start();

    expect(started.deepLink).toBe(
      `https://t.me/${BOT_USERNAME}?start=${DEVICE_AUTH_START_PREFIX}${started.nonce}`,
    );

    // Telegram `/start` parametri uchun qattiq chegara qo'yadi: 64 belgi
    // va faqat `A-Za-z0-9_-`. Buzilsa, deep-link jimgina ishlamay
    // qo'yardi — foydalanuvchi botga tushardi, lekin kod yo'qolardi.
    const startParam = `${DEVICE_AUTH_START_PREFIX}${started.nonce}`;
    expect(startParam.length).toBeLessThanOrEqual(64);
    expect(startParam).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('xom sirlar Redis\'da SAQLANMAYDI — faqat xesh', async () => {
    const started = await service.start();
    const stored = await redis.get(redis.keys()[0]!);

    expect(stored).not.toContain(started.pollSecret);
    expect(stored).not.toContain(started.nonce);
  });

  it('yangi so\'rov PENDING holatda bo\'ladi', async () => {
    const started = await service.start();
    const result = await service.poll(started.nonce, started.pollSecret);

    expect(result).toEqual({ status: DeviceAuthStatus.PENDING });
  });
});

describe('DeviceAuthService — to\'liq oqim', () => {
  it('start → /start → tasdiqlash → poll sessiya beradi', async () => {
    const started = await service.start();

    expect(await service.markAwaitingConfirmation(started.nonce, user)).toBe('ok');
    expect(await service.poll(started.nonce, started.pollSecret)).toEqual({
      status: DeviceAuthStatus.AWAITING_CONFIRMATION,
    });

    expect(await service.resolve(started.nonce, user.id, 'confirm')).toBe('ok');

    const result = await service.poll(started.nonce, started.pollSecret);
    expect(result).toEqual({ status: DeviceAuthStatus.CONFIRMED, user });
  });

  it('rad etilsa foydalanuvchi ma\'lumoti QAYTMAYDI', async () => {
    const started = await service.start();
    await service.markAwaitingConfirmation(started.nonce, user);
    await service.resolve(started.nonce, user.id, 'reject');

    const result = await service.poll(started.nonce, started.pollSecret);

    expect(result).toEqual({ status: DeviceAuthStatus.REJECTED });
    // `user` maydoni umuman bo'lmasligi kerak — REJECTED sessiya
    // bermaydi va identity'ni oshkor qilmaydi.
    expect(result).not.toHaveProperty('user');
  });
});

describe('DeviceAuthService — xavfsizlik', () => {
  /**
   * ENG MUHIM TEST.
   *
   * Hujum: hujumchi o'z qurilmasida so'rov ochadi va deep-link'ni
   * qurbonga begona bahona bilan yuboradi ("bonusni olish uchun
   * bosing"). Qurbon `/start` bosadi.
   *
   * Agar `/start` ning O'ZI sessiya berganida, hujumchining kutayotgan
   * qurilmasi (unda pollSecret bor) qurbonning hisobiga kirib olardi.
   */
  it('`/start` ning o\'zi sessiya BERMAYDI — tasdiqlash shart', async () => {
    const started = await service.start();
    await service.markAwaitingConfirmation(started.nonce, user);

    const result = await service.poll(started.nonce, started.pollSecret);

    expect(result).toEqual({ status: DeviceAuthStatus.AWAITING_CONFIRMATION });
    expect(result).not.toHaveProperty('user');
  });

  /**
   * Hujum: deep-link oshkora joydan (chat tarixi, clipboard) topildi.
   * `nonce` bilan birga `pollSecret` ham kerak bo'lgani uchun bu
   * yetarli emas.
   */
  it('noto\'g\'ri pollSecret bilan sessiya olib bo\'lmaydi', async () => {
    const started = await service.start();
    await service.markAwaitingConfirmation(started.nonce, user);
    await service.resolve(started.nonce, user.id, 'confirm');

    const stolen = await service.start(); // Hujumchining o'z sirlari.

    expect(await service.poll(started.nonce, stolen.pollSecret)).toBeNull();

    // Haqiqiy egasi hali ham ola oladi — noto'g'ri urinish yozuvni
    // buzmagan bo'lishi kerak.
    expect(await service.poll(started.nonce, started.pollSecret)).toEqual({
      status: DeviceAuthStatus.CONFIRMED,
      user,
    });
  });

  /**
   * Hujum: tasdiqlash xabari boshqa chatga uzatildi va uni ko'rgan
   * begona odam tugmani bosdi.
   */
  it('tugmani BOSHQA odam bossa — holat o\'zgarmaydi', async () => {
    const started = await service.start();
    await service.markAwaitingConfirmation(started.nonce, user);

    expect(await service.resolve(started.nonce, otherUser.id, 'confirm')).toBe('wrong-user');

    // Hali ham tasdiqlashni kutmoqda — begona uni na tasdiqlay,
    // na rad eta oldi.
    expect(await service.poll(started.nonce, started.pollSecret)).toEqual({
      status: DeviceAuthStatus.AWAITING_CONFIRMATION,
    });
  });

  it('tasdiqlangan so\'rov FAQAT BIR MARTA ishlatiladi', async () => {
    const started = await service.start();
    await service.markAwaitingConfirmation(started.nonce, user);
    await service.resolve(started.nonce, user.id, 'confirm');

    expect(await service.poll(started.nonce, started.pollSecret)).toEqual({
      status: DeviceAuthStatus.CONFIRMED,
      user,
    });

    // Ikkinchi marta — yo'q. Yozuv o'chirilgan.
    expect(await service.poll(started.nonce, started.pollSecret)).toBeNull();
  });

  it('takroriy `/start` allaqachon javob berilgan so\'rovni qayta ochmaydi', async () => {
    const started = await service.start();
    await service.markAwaitingConfirmation(started.nonce, user);
    await service.resolve(started.nonce, user.id, 'reject');

    // Eski deep-link qayta yuborilsa, REJECTED holat tiklanmasligi kerak.
    expect(await service.markAwaitingConfirmation(started.nonce, user)).toBe('gone');

    expect(await service.poll(started.nonce, started.pollSecret)).toEqual({
      status: DeviceAuthStatus.REJECTED,
    });
  });

  /**
   * Har bosqichda TTL yangilanganida, hujumchi so'rovni cheksiz
   * "tirik" ushlab turishi mumkin bo'lardi. Oyna so'rov OCHILGANIDAN
   * boshlab sanaladi.
   */
  it('holat o\'zgarishi TTL\'ni UZAYTIRMAYDI', async () => {
    const started = await service.start();
    const key = redis.keys()[0]!;

    expect(redis.ttlOf(key)).toBe(TTL);

    await service.markAwaitingConfirmation(started.nonce, user);
    await service.resolve(started.nonce, user.id, 'confirm');

    // `KEEPTTL` ishlatilgani uchun TTL boshlang'ich qiymatda qolgan —
    // hech bir bosqich uni yangilamagan.
    expect(redis.ttlOf(key)).toBe(TTL);
  });

  it('muddati o\'tgan so\'rov hech qanday holatda tiklanmaydi', async () => {
    const started = await service.start();
    redis.expireAll();

    expect(await service.markAwaitingConfirmation(started.nonce, user)).toBe('gone');
    expect(await service.resolve(started.nonce, user.id, 'confirm')).toBe('gone');
    expect(await service.poll(started.nonce, started.pollSecret)).toBeNull();
  });

  it('tasdiqlashsiz `resolve` ishlamaydi (PENDING → CONFIRMED sakrash yo\'q)', async () => {
    const started = await service.start();

    // Foydalanuvchi hali botga o'tmagan — bog'lanish yo'q, demak
    // tasdiqlaydigan narsa ham yo'q.
    expect(await service.resolve(started.nonce, user.id, 'confirm')).toBe('gone');

    expect(await service.poll(started.nonce, started.pollSecret)).toEqual({
      status: DeviceAuthStatus.PENDING,
    });
  });
});
