import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { TelegramVerifyService } from '../src/modules/auth/telegram-verify.service';
import { AppError } from '../src/shared/errors/app-error';

const BOT_TOKEN = '123456:TEST-BOT-TOKEN-FOR-UNIT-TESTS';

/** Test uchun haqiqiy imzolangan initData quradi. */
function buildInitData(params: Record<string, string>): string {
  const checkString = Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const hash = createHmac('sha256', secretKey).update(checkString).digest('hex');

  const search = new URLSearchParams(params);
  search.set('hash', hash);
  return search.toString();
}

const NOW = new Date('2026-07-19T12:00:00Z');
const nowSeconds = Math.floor(NOW.getTime() / 1000);

/**
 * Vaqt soxta taymer bilan boshqariladi.
 *
 * Ilgari servis `now: () => Date` parametrini olardi — bu qo'lda
 * yozilgan tekshiruv uchun kerak edi. Endi muddatni kutubxona
 * hisoblaydi va u tizim vaqtiga qaraydi, shuning uchun testda tizim
 * vaqtining o'zi qotiriladi. Bu ancha ishonchli: kutubxona vaqtni
 * qayerdan olishini bilishimiz shart emas.
 */
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

function makeService(maxAgeSeconds = 3600) {
  return new TelegramVerifyService({ botToken: BOT_TOKEN, maxAgeSeconds });
}

const validUser = JSON.stringify({ id: 111222333, first_name: 'Shohruz', username: 'shohruz' });

describe('TelegramVerifyService — imzo tekshiruvi', () => {
  it('to\'g\'ri imzolangan initData ni qabul qiladi', () => {
    const initData = buildInitData({
      user: validUser,
      auth_date: String(nowSeconds - 10),
      query_id: 'AAH123',
    });

    const result = makeService().verify(initData);

    expect(result.user.id).toBe(111222333);
    expect(result.user.first_name).toBe('Shohruz');
    expect(result.queryId).toBe('AAH123');
  });

  it('hash o\'zgartirilgan bo\'lsa rad etadi', () => {
    const initData = buildInitData({ user: validUser, auth_date: String(nowSeconds) });
    const tampered = initData.replace(/hash=[a-f0-9]+/, `hash=${'0'.repeat(64)}`);

    expect(() => makeService().verify(tampered)).toThrowError(AppError);
  });

  it('payload o\'zgartirilsa (boshqa telegram id) rad etadi', () => {
    // Eng muhim hujum: hujumchi user.id ni almashtirib, boshqa
    // foydalanuvchi nomidan kirishga urinadi.
    const initData = buildInitData({ user: validUser, auth_date: String(nowSeconds) });
    const tampered = initData.replace('111222333', '999888777');

    expect(() => makeService().verify(tampered)).toThrowError(AppError);
  });

  it('hash umuman bo\'lmasa rad etadi', () => {
    const search = new URLSearchParams({ user: validUser, auth_date: String(nowSeconds) });
    expect(() => makeService().verify(search.toString())).toThrowError(AppError);
  });
});

describe('TelegramVerifyService — replay himoyasi', () => {
  it('eskirgan initData ni rad etadi (imzo to\'g\'ri bo\'lsa ham)', () => {
    const initData = buildInitData({
      user: validUser,
      auth_date: String(nowSeconds - 7200), // 2 soat oldin
    });

    expect(() => makeService(3600).verify(initData)).toThrowError(AppError);
  });

  it('kelajakdagi auth_date ni rad etadi', () => {
    const initData = buildInitData({
      user: validUser,
      auth_date: String(nowSeconds + 600),
    });

    expect(() => makeService().verify(initData)).toThrowError(AppError);
  });

  it('kichik clock skew ga (30s) toqat qiladi', () => {
    const initData = buildInitData({
      user: validUser,
      auth_date: String(nowSeconds + 30),
    });

    expect(() => makeService().verify(initData)).not.toThrow();
  });
});

describe('TelegramVerifyService — payload validatsiyasi', () => {
  it('bot akkauntlarini rad etadi', () => {
    const initData = buildInitData({
      user: JSON.stringify({ id: 1, first_name: 'Bot', is_bot: true }),
      auth_date: String(nowSeconds),
    });

    expect(() => makeService().verify(initData)).toThrowError(AppError);
  });

  it('buzilgan user JSON ni rad etadi', () => {
    const initData = buildInitData({
      user: '{not-valid-json',
      auth_date: String(nowSeconds),
    });

    expect(() => makeService().verify(initData)).toThrowError(AppError);
  });
});
