import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { SettingKey } from '@qorgon/database';
import { BalanceService } from '../src/modules/balances/balance.service';

/**
 * Do'konga xos komissiya (`Store.commissionAmount`).
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Komissiya endi UCH qatlamli: do'kon → mahalla → global. Qatlam
 *  tartibi buzilsa hech qanday xato chiqmaydi — shunchaki har
 *  buyurtmada NOTO'G'RI summa yechiladi va buni faqat oylik hisobda
 *  sezish mumkin.
 *
 *  Ikki nozik joy shu yerda mahkamlangan:
 *    1. Do'kon tarifi bo'lsa, mahalla tarifi UMUMAN o'qilmasligi kerak
 *       (aks holda kelishilgan tarif jimgina e'tiborsiz qolardi).
 *    2. Do'kon tarifi `null` bo'lsa — eskicha mahalla tarifi. Bu
 *       mavjud do'konlarning hammasi uchun amaldagi holat.
 * ══════════════════════════════════════════════════════════════════════
 */

const ORDER_ID = 'order-1';
const STORE_ID = 'store-1';
const COURIER_ID = 'courier-1';
const NEIGHBORHOOD_ID = 'neighborhood-1';

/** Mahalla tariflari: do'kon 3000, kuryer 2000. */
function mockSettings() {
  return {
    getDecimalString: vi.fn().mockImplementation((key: string) => {
      if (key === SettingKey.COMMISSION_STORE_AMOUNT) return Promise.resolve('3000');
      if (key === SettingKey.COMMISSION_COURIER_AMOUNT) return Promise.resolve('2000');
      return Promise.resolve('10000');
    }),
  } as any;
}

interface MockBalance {
  id: string;
  amount: Prisma.Decimal;
  currency: string;
}

/**
 * `deductCommissions` uchun minimal tranzaksiya mijozi.
 *
 * @param storeCommission do'konning alohida tarifi (`null` — yo'q)
 */
function mockTx(storeCommission: string | null) {
  // `Record<string, …>` ATAYLAB: quyida `where.storeId ?? where.courierId`
  // bilan indekslanadi va u `any`. Obyekt literal tipi bo'lsa,
  // `any` bilan indekslash implicit-any xatosini beradi.
  const balances: Record<string, MockBalance> = {
    [STORE_ID]: {
      id: 'balance-store',
      amount: new Prisma.Decimal('100000'),
      currency: 'UZS',
    },
    [COURIER_ID]: {
      id: 'balance-courier',
      amount: new Prisma.Decimal('100000'),
      currency: 'UZS',
    },
  };

  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    store: {
      findUnique: vi.fn().mockResolvedValue({
        commissionAmount: storeCommission === null ? null : new Prisma.Decimal(storeCommission),
      }),
    },
    balance: {
      findFirst: vi.fn().mockImplementation(({ where }: any) =>
        Promise.resolve(balances[where.storeId ?? where.courierId]),
      ),
      update: vi.fn().mockResolvedValue({}),
    },
    balanceTransaction: {
      createMany: vi.fn().mockResolvedValue({ count: 2 }),
    },
  } as any;
}

function makeService(settingsService: any) {
  return new BalanceService({} as any, settingsService, {} as any, {
    balanceChanged: () => {},
  } as any);
}

async function deduct(tx: any, settingsService: any) {
  return makeService(settingsService).deductCommissions(tx, {
    orderId: ORDER_ID,
    storeId: STORE_ID,
    courierId: COURIER_ID,
    neighborhoodId: NEIGHBORHOOD_ID,
  });
}

/**
 * Natijadagi yozuvni oladi.
 *
 * `deductCommissions` massiv qaytaradi, `noUncheckedIndexedAccess` esa
 * uning elementini `T | undefined` deb biladi. Destrukturizatsiya
 * qilib `store.delta` yozish typecheck'da yiqilardi.
 *
 * Bu yerda `!` ishlatilmaydi: yozuv umuman qaytmasligi ham XATO va u
 * "undefined ustida o'qish" emas, aniq xabar bilan ko'rinishi kerak.
 */
function entry<T>(result: T[], index: number): T {
  const value = result[index];
  if (value === undefined) {
    throw new Error(`deductCommissions natijasida ${index}-yozuv yo'q`);
  }
  return value;
}

describe('deductCommissions — do\'konga xos komissiya', () => {
  it('do\'kon tarifi bo\'lsa mahalla tarifi O\'RNIGA ishlatiladi', async () => {
    const tx = mockTx('7500');
    const settings = mockSettings();

    const store = entry(await deduct(tx, settings), 0);

    // Mahalla tarifi 3000 edi — do'kon kelishuvi uni bosib o'tishi kerak.
    expect(store.delta.toString()).toBe('-7500');
    expect(store.amount.toString()).toBe('92500');
  });

  it('do\'kon tarifi bo\'lsa do\'kon sozlamasi UMUMAN o\'qilmaydi', async () => {
    const tx = mockTx('7500');
    const settings = mockSettings();

    await deduct(tx, settings);

    // Kuryer tarifi hamon sozlamadan keladi — faqat do'konniki o'tkazib
    // yuborilishi kerak. Ikkalasi bir xil chaqiruvda bo'lgani uchun
    // kalitni aniq tekshiramiz.
    const readKeys = settings.getDecimalString.mock.calls.map((c: unknown[]) => c[0]);
    expect(readKeys).not.toContain(SettingKey.COMMISSION_STORE_AMOUNT);
    expect(readKeys).toContain(SettingKey.COMMISSION_COURIER_AMOUNT);
  });

  it('do\'kon tarifi yo\'q bo\'lsa mahalla tarifiga tushadi', async () => {
    const tx = mockTx(null);
    const settings = mockSettings();

    const store = entry(await deduct(tx, settings), 0);

    expect(store.delta.toString()).toBe('-3000');
    expect(store.amount.toString()).toBe('97000');
  });

  it('kuryer komissiyasi do\'kon tarifidan TA\'SIRLANMAYDI', async () => {
    const tx = mockTx('7500');
    const settings = mockSettings();

    const courier = entry(await deduct(tx, settings), 1);

    expect(courier.delta.toString()).toBe('-2000');
    expect(courier.amount.toString()).toBe('98000');
  });

  it('do\'kon tarifi 0 bo\'lsa komissiya yechilmaydi (mahalla tarifiga TUSHMAYDI)', async () => {
    // Nozik: `0 ?? default` emas, `null ?? default` bo'lishi kerak.
    // Agar kodda `||` ishlatilsa, 0 "yo'q" deb qabul qilinib, bepul
    // kelishilgan do'kondan mahalla tarifi yechilib ketardi.
    const tx = mockTx('0');
    const settings = mockSettings();

    const store = entry(await deduct(tx, settings), 0);

    expect(store.delta.toString()).toBe('0');
    expect(store.amount.toString()).toBe('100000');
  });
});
