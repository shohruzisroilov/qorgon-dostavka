import { describe, it, expect, vi } from 'vitest';
import { SettingKey } from '@qorgon/database';
import { SettingsService } from '../src/modules/settings/settings.service';

/**
 * Sozlamalarning ikki qatlami: global standart + mahalla qiymati.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Bu mantiq PUL bilan bog'liq: komissiya stavkasi noto'g'ri qatlamdan
 *  o'qilsa, har buyurtmada noto'g'ri summa yechiladi va buni hech kim
 *  darhol sezmaydi.
 *
 *  Ayniqsa nozik joy — ustiga yozish tartibi. Agar mahalla qatorlari
 *  global qatorlardan OLDIN qo'llansa, global qiymat mahallanikini
 *  bosib ketadi va mahalla tarifi umuman ishlamaydi.
 * ══════════════════════════════════════════════════════════════════════
 */

const NEIGHBORHOOD = 'neighborhood-1';

/** Redis yo'q — cache o'tkazib yuboriladi, har safar DB o'qiladi. */
function mockRedis() {
  return {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
    keys: vi.fn().mockResolvedValue([]),
  } as any;
}

function mockPrisma(rows: Array<{ key: string; value: string; neighborhoodId: string | null }>) {
  return {
    systemSettings: {
      findMany: vi.fn().mockImplementation(({ where }: any) => {
        // Servis global + so'ralgan mahalla qatorlarini oladi.
        const wanted = where.OR.map((o: any) => o.neighborhoodId);
        return Promise.resolve(rows.filter((r) => wanted.includes(r.neighborhoodId)));
      }),
    },
  } as any;
}

describe('SettingsService — mahalla qamrovi', () => {
  it('mahalla qiymati bo\'lmasa global standartga tushadi', async () => {
    const service = new SettingsService(
      mockPrisma([
        { key: SettingKey.COMMISSION_STORE_AMOUNT, value: '3000', neighborhoodId: null },
      ]),
      mockRedis(),
    );

    const value = await service.getDecimalString(
      SettingKey.COMMISSION_STORE_AMOUNT,
      NEIGHBORHOOD,
    );

    expect(value).toBe('3000');
  });

  it('mahalla qiymati global standart USTIGA yoziladi', async () => {
    const service = new SettingsService(
      mockPrisma([
        { key: SettingKey.COMMISSION_STORE_AMOUNT, value: '3000', neighborhoodId: null },
        { key: SettingKey.COMMISSION_STORE_AMOUNT, value: '7777', neighborhoodId: NEIGHBORHOOD },
      ]),
      mockRedis(),
    );

    const value = await service.getDecimalString(
      SettingKey.COMMISSION_STORE_AMOUNT,
      NEIGHBORHOOD,
    );

    expect(value).toBe('7777');
  });

  it('boshqa mahallaning qiymati SIZIB O\'TMAYDI', async () => {
    // Eng xavfli holat: bir mahalla tarifi ikkinchisiga qo'llanib
    // ketishi. Servis so'rovda faqat kerakli mahallani so'raydi.
    const service = new SettingsService(
      mockPrisma([
        { key: SettingKey.COMMISSION_STORE_AMOUNT, value: '3000', neighborhoodId: null },
        { key: SettingKey.COMMISSION_STORE_AMOUNT, value: '7777', neighborhoodId: 'boshqa' },
      ]),
      mockRedis(),
    );

    const value = await service.getDecimalString(
      SettingKey.COMMISSION_STORE_AMOUNT,
      NEIGHBORHOOD,
    );

    expect(value).toBe('3000');
  });

  it('global qamrov (null) mahalla qiymatlarini KO\'RMAYDI', async () => {
    const service = new SettingsService(
      mockPrisma([
        { key: SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES, value: '10', neighborhoodId: null },
        {
          key: SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES,
          value: '3',
          neighborhoodId: NEIGHBORHOOD,
        },
      ]),
      mockRedis(),
    );

    const value = await service.getInt(SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES, null);

    expect(value).toBe(10);
  });

  it('global o\'zgarganda BARCHA mahalla cache\'lari tozalanadi', async () => {
    // Mahalla cache'i global qiymatga tushgan bo'lishi mumkin —
    // u ham eskiradi. Faqat global kalitni o'chirish yetarli emas.
    const redis = mockRedis();
    redis.keys.mockResolvedValue(['settings:global', 'settings:n-1', 'settings:n-2']);

    const service = new SettingsService(mockPrisma([]), redis);
    await service.invalidate(null);

    expect(redis.keys).toHaveBeenCalledWith('settings:*');
    expect(redis.del).toHaveBeenCalledWith('settings:global', 'settings:n-1', 'settings:n-2');
  });

  it('mahalla o\'zgarganda faqat O\'SHA cache tozalanadi', async () => {
    const redis = mockRedis();
    const service = new SettingsService(mockPrisma([]), redis);

    await service.invalidate(NEIGHBORHOOD);

    expect(redis.del).toHaveBeenCalledWith(`settings:${NEIGHBORHOOD}`);
    expect(redis.keys).not.toHaveBeenCalled();
  });
});
