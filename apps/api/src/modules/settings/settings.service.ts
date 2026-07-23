import type { PrismaClient } from '@prisma/client';
import type { Redis } from 'ioredis';
import { SettingKey } from '@qorgon/database';
import { AppError, ErrorCode } from '../../shared/errors/app-error';

/**
 * Sozlamalarni o'qiydi (komissiya, timeout va h.k.).
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Ikki qatlam: global standart + mahalla qiymati
 *
 *  Har bir kalit ikki joyda bo'lishi mumkin:
 *    • `neighborhoodId = NULL`   — global standart (ADMIN belgilaydi)
 *    • `neighborhoodId = <uuid>` — mahalla qiymati (SUPER_ADMIN)
 *
 *  O'qishda avval mahalla qiymati qidiriladi, topilmasa globalga
 *  tushiladi. Shu sababli yangi mahalla hech narsa sozlamasdan ham
 *  ishlay boshlaydi.
 *
 *  Barcha `get*` metodlari `neighborhoodId` ni MAJBURIY oladi (`null`
 *  bo'lishi mumkin — global). Ataylab majburiy: ixtiyoriy bo'lganda
 *  uni uzatishni unutish oson bo'lardi va chaqiruvchi bilmagan holda
 *  global qiymat bilan ishlab ketaverardi — ya'ni mahalla tarifi
 *  jimgina e'tiborsiz qolardi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * Sozlamalar HAR BUYURTMADA o'qiladi (komissiya hisoblash, timer
 * belgilash), shuning uchun cache shart.
 *
 * TTL qisqa (60s): admin qiymatni o'zgartirsa, bir daqiqada kuchga kiradi.
 * Bu moliyaviy qiymat bo'lgani uchun uzoq TTL xavfli — komissiya
 * o'zgartirilgach eski qiymat bo'yicha pul yechilib turgan bo'lardi.
 */
const CACHE_TTL_SECONDS = 60;

/** Har mahalla o'z cache kaliti bilan — biri ikkinchisini ko'rmasin. */
function cacheKey(neighborhoodId: string | null): string {
  return `settings:${neighborhoodId ?? 'global'}`;
}

export class SettingsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly redis: Redis,
  ) {}

  /**
   * Cache'ni tozalaydi.
   *
   * Global qiymat o'zgarsa, MAHALLA cache'lari ham eskiradi — ular
   * global qiymatga tushgan bo'lishi mumkin. Shuning uchun global
   * o'zgarishda hamma kalit tozalanadi.
   */
  async invalidate(neighborhoodId: string | null): Promise<void> {
    if (neighborhoodId !== null) {
      await this.redis.del(cacheKey(neighborhoodId));
      return;
    }

    const keys = await this.redis.keys('settings:*');
    if (keys.length > 0) await this.redis.del(...keys);
  }

  /**
   * Kalit → qiymat xaritasi: global standart ustiga mahalla qiymati.
   */
  private async loadAll(neighborhoodId: string | null): Promise<Record<string, string>> {
    const key = cacheKey(neighborhoodId);

    try {
      const cached = await this.redis.get(key);
      if (cached) return JSON.parse(cached) as Record<string, string>;
    } catch {
      // Redis ishlamasa DB'ga tushamiz — sozlama o'qish to'xtamasligi kerak.
    }

    // Global va mahalla qatorlari BITTA so'rovda olinadi.
    const rows = await this.prisma.systemSettings.findMany({
      where: {
        OR: [{ neighborhoodId: null }, ...(neighborhoodId ? [{ neighborhoodId }] : [])],
      },
      select: { key: true, value: true, neighborhoodId: true },
    });

    // Avval global, keyin mahalla — mahalla qiymati ustiga yoziladi.
    const map: Record<string, string> = {};
    for (const r of rows) if (r.neighborhoodId === null) map[r.key] = r.value;
    for (const r of rows) if (r.neighborhoodId !== null) map[r.key] = r.value;

    try {
      await this.redis.set(key, JSON.stringify(map), 'EX', CACHE_TTL_SECONDS);
    } catch {
      // cache yozilmasa ham davom etamiz
    }

    return map;
  }

  /**
   * Butun sonli sozlama.
   *
   * Sozlama yo'q yoki buzilgan bo'lsa — XATO beramiz, default qiymatga
   * tushmaymiz. Sabab: komissiya sozlamasi yo'qolgan bo'lsa, jimgina
   * 0 dan foydalanish pul yo'qotishga olib keladi. Ochiq xato esa
   * muammoni darhol ko'rsatadi.
   */
  async getInt(key: SettingKey, neighborhoodId: string | null): Promise<number> {
    const all = await this.loadAll(neighborhoodId);
    const raw = all[key];

    if (raw === undefined) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Tizim sozlanmagan',
        internalDetail: `SystemSettings da "${key}" yo'q — seed bajarilganmi?`,
      });
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Tizim sozlamasi buzilgan',
        internalDetail: `"${key}" = "${raw}" — son emas`,
      });
    }

    return parsed;
  }

  /** Pul qiymatlari string sifatida qaytariladi (Decimal aniqligi saqlansin). */
  async getDecimalString(key: SettingKey, neighborhoodId: string | null): Promise<string> {
    const all = await this.loadAll(neighborhoodId);
    const raw = all[key];

    if (raw === undefined) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Tizim sozlanmagan',
        internalDetail: `SystemSettings da "${key}" yo'q`,
      });
    }

    if (!/^\d+(\.\d+)?$/.test(raw)) {
      throw new AppError({
        statusCode: 500,
        code: ErrorCode.INTERNAL_ERROR,
        message: 'Tizim sozlamasi buzilgan',
        internalDetail: `"${key}" = "${raw}" — musbat o'nlik son emas`,
      });
    }

    return raw;
  }

  /**
   * Mini App / do'konchiga ko'rsatiladigan ochiq sozlamalar.
   *
   * Foydalanuvchi o'z mahallasining tariflarini ko'radi — global
   * standartni emas.
   */
  async getPublic(neighborhoodId: string | null): Promise<Record<string, string>> {
    const all = await this.loadAll(neighborhoodId);
    return {
      commissionStoreAmount: all[SettingKey.COMMISSION_STORE_AMOUNT] ?? '0',
      commissionCourierAmount: all[SettingKey.COMMISSION_COURIER_AMOUNT] ?? '0',
      balanceMinThreshold: all[SettingKey.BALANCE_MIN_THRESHOLD] ?? '0',
      orderConfirmTimeoutMinutes: all[SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES] ?? '10',
      orderDeliveryFee: all[SettingKey.ORDER_DELIVERY_FEE] ?? '8000',
    };
  }

  /**
   * Sozlamani yozadi.
   *
   * @param neighborhoodId `null` — global standart (faqat ADMIN).
   *   Aks holda shu mahalla qiymati (SUPER_ADMIN o'z mahallasi uchun).
   *
   * Qamrov tekshiruvi BU YERDA emas, route darajasida: servis kimning
   * nomidan chaqirilayotganini bilmaydi.
   */
  async updateSetting(
    key: SettingKey,
    value: string,
    neighborhoodId: string | null,
  ): Promise<void> {
    // `upsert` ishlatilmaydi: `@@unique([key, neighborhoodId])` NULL
    // holatda ishlamaydi (Postgres NULL'larni farqli deb biladi),
    // shuning uchun global qator uchun qidiruv qo'lda qilinadi.
    const existing = await this.prisma.systemSettings.findFirst({
      where: { key, neighborhoodId },
      select: { id: true },
    });

    if (existing) {
      await this.prisma.systemSettings.update({
        where: { id: existing.id },
        data: { value },
      });
    } else {
      await this.prisma.systemSettings.create({
        data: { key, value, neighborhoodId },
      });
    }

    await this.invalidate(neighborhoodId);
  }
}
