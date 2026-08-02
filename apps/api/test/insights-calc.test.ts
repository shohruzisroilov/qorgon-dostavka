/**
 * Chuqur tahlil hisob-kitoblari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test kerak
 *
 *  Bu raqamlar ustida QAROR qabul qilinadi: "kuryer yetishmayapti",
 *  "bu do'kon javob bermayapti", "mijozlar qaytmayapti". Xato hisob
 *  ekranda xato ko'rinmaydi — u shunchaki boshqa raqam bo'lib turadi
 *  va admin unga ishonadi.
 *
 *  Ayniqsa chegara holatlari muhim: bo'sh davr, tugallanmagan
 *  buyurtma, yozilmagan vaqt belgisi. Amalda ma'lumot deyarli har
 *  doim chala bo'ladi.
 * ══════════════════════════════════════════════════════════════════════
 */
import { describe, expect, it } from 'vitest';
import {
  computeCustomerLoyalty,
  computeDaily,
  computeFunnel,
  computeLosses,
  computeMoney,
  computeStoreReliability,
  computeTiming,
  normalizeCancelNote,
  type InsightOrder,
} from '../src/modules/admin/insights.calc';

/** Sinov buyurtmasi — faqat kerakli maydonlar ko'rsatiladi. */
function order(overrides: Partial<InsightOrder> = {}): InsightOrder {
  return {
    storeId: 'store-1',
    courierId: 'courier-1',
    customerId: 'customer-1',
    status: 'COMPLETED',
    createdAt: new Date('2026-08-02T10:00:00.000Z'),
    confirmedAt: null,
    pickedUpAt: null,
    deliveredAt: null,
    completedAt: null,
    courierSearchFailedAt: null,
    totalAmount: 0,
    subtotalAmount: 0,
    deliveryFee: 0,
    ...overrides,
  };
}

const at = (iso: string) => new Date(iso);

describe('computeTiming', () => {
  it('har bosqichni alohida hisoblaydi', () => {
    const timing = computeTiming([
      order({
        createdAt: at('2026-08-02T10:00:00Z'),
        confirmedAt: at('2026-08-02T10:05:00Z'),
        pickedUpAt: at('2026-08-02T10:20:00Z'),
        deliveredAt: at('2026-08-02T10:35:00Z'),
        completedAt: at('2026-08-02T10:40:00Z'),
      }),
    ]);

    expect(timing.storeResponse.medianMinutes).toBe(5);
    expect(timing.pickup.medianMinutes).toBe(15);
    expect(timing.delivery.medianMinutes).toBe(15);
    expect(timing.total.medianMinutes).toBe(40);
  });

  it('chala buyurtma butun qatorni hisobdan chiqarmaydi', () => {
    // Kuryer yetkazgan, lekin tasdiqlash vaqti yozilmagan — yetkazish
    // o'rtachasiga baribir kirishi kerak.
    const timing = computeTiming([
      order({
        confirmedAt: null,
        pickedUpAt: at('2026-08-02T10:00:00Z'),
        deliveredAt: at('2026-08-02T10:12:00Z'),
      }),
    ]);

    expect(timing.storeResponse.sampleSize).toBe(0);
    expect(timing.storeResponse.medianMinutes).toBeNull();
    expect(timing.delivery.medianMinutes).toBe(12);
  });

  it('mediana bitta uzoq buyurtmadan siljimaydi', () => {
    // Aynan shu sabab mediana asosiy ko'rsatkich: bitta 5 soatlik
    // buyurtma o'rtachani ikki barobar oshirib yuboradi.
    const orders = [5, 6, 7, 300].map((minutes) =>
      order({
        createdAt: at('2026-08-02T10:00:00Z'),
        confirmedAt: new Date(at('2026-08-02T10:00:00Z').getTime() + minutes * 60000),
      }),
    );

    const timing = computeTiming(orders);
    expect(timing.storeResponse.medianMinutes).toBe(6.5);
    expect(timing.storeResponse.avgMinutes).toBe(79.5);
  });

  it('manfiy davomiylikni tashlab yuboradi', () => {
    // Soat siljishi yoki qo'lda tuzatilgan yozuv.
    const timing = computeTiming([
      order({
        createdAt: at('2026-08-02T10:00:00Z'),
        confirmedAt: at('2026-08-02T09:00:00Z'),
      }),
    ]);

    expect(timing.storeResponse.sampleSize).toBe(0);
  });

  it('bo\'sh ro\'yxatda yiqilmaydi', () => {
    const timing = computeTiming([]);
    expect(timing.total.medianMinutes).toBeNull();
    expect(timing.total.sampleSize).toBe(0);
  });
});

describe('computeLosses', () => {
  it('bekor qilinganlarni bosqich bo\'yicha ajratadi', () => {
    const losses = computeLosses([
      // Do'kon umuman tasdiqlamagan.
      order({ status: 'CANCELLED' }),
      // Tasdiqlangan, lekin kuryer olishidan oldin bekor.
      order({ status: 'CANCELLED', confirmedAt: at('2026-08-02T10:05:00Z') }),
      // Kuryer yo'lda ekanida bekor — eng qimmat yo'qotish.
      order({
        status: 'CANCELLED',
        confirmedAt: at('2026-08-02T10:05:00Z'),
        pickedUpAt: at('2026-08-02T10:20:00Z'),
      }),
      order({ status: 'COMPLETED' }),
    ]);

    expect(losses.cancelledTotal).toBe(3);
    expect(losses.storeNeverConfirmed).toBe(1);
    expect(losses.cancelledBeforePickup).toBe(1);
    expect(losses.cancelledInTransit).toBe(1);
  });

  it('kuryer topilmagan buyurtmalarni alohida sanaydi', () => {
    // Bu bekor qilingan bo'lishi ham, do'kon qayta chaqirib
    // muvaffaqiyatli tugagan bo'lishi ham mumkin — shuning uchun
    // bekor qilish guruhlariga qo'shilmaydi.
    const losses = computeLosses([
      order({ status: 'COMPLETED', courierSearchFailedAt: at('2026-08-02T10:30:00Z') }),
      order({ status: 'CANCELLED', courierSearchFailedAt: at('2026-08-02T10:30:00Z') }),
    ]);

    expect(losses.courierNotFound).toBe(2);
    expect(losses.cancelledTotal).toBe(1);
  });
});

describe('computeStoreReliability', () => {
  it('tasdiqlamaslik darajasini hisoblaydi', () => {
    const rows = computeStoreReliability(
      [
        order({ storeId: 's1', status: 'CANCELLED' }),
        order({ storeId: 's1', status: 'COMPLETED', confirmedAt: at('2026-08-02T10:03:00Z') }),
        order({ storeId: 's1', status: 'COMPLETED', confirmedAt: at('2026-08-02T10:01:00Z') }),
        order({ storeId: 's1', status: 'COMPLETED', confirmedAt: at('2026-08-02T10:02:00Z') }),
      ],
      new Map([['s1', 'Baraka Market']]),
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe('Baraka Market');
    expect(rows[0]!.totalOrders).toBe(4);
    expect(rows[0]!.unconfirmedOrders).toBe(1);
    expect(rows[0]!.failureRate).toBe(25);
    expect(rows[0]!.responseMinutes.medianMinutes).toBe(2);
  });

  it('hali kutayotgan buyurtmani do\'konga ayb qilmaydi', () => {
    // `confirmedAt` bo'sh, lekin buyurtma hali bekor bo'lmagan —
    // do'kon javob berishga ulgurishi mumkin.
    const rows = computeStoreReliability(
      [order({ storeId: 's1', status: 'WAITING_FOR_STORE' })],
      new Map([['s1', 'Baraka']]),
    );

    expect(rows[0]!.unconfirmedOrders).toBe(0);
    expect(rows[0]!.failureRate).toBe(0);
  });

  it('eng yomon do\'kon birinchi turadi', () => {
    const rows = computeStoreReliability(
      [
        order({ storeId: 'yaxshi', status: 'COMPLETED', confirmedAt: at('2026-08-02T10:01:00Z') }),
        order({ storeId: 'yomon', status: 'CANCELLED' }),
      ],
      new Map([
        ['yaxshi', 'Yaxshi'],
        ['yomon', 'Yomon'],
      ]),
    );

    expect(rows[0]!.name).toBe('Yomon');
  });

  it('nomi topilmagan do\'kon uchun ham qator qaytaradi', () => {
    const rows = computeStoreReliability([order({ storeId: 'yo-q' })], new Map());
    expect(rows[0]!.name).toBe("Noma'lum do'kon");
  });
});

describe('computeDaily', () => {
  it('buyurtmasiz kunlarni nol bilan to\'ldiradi', () => {
    // Busiz grafikda 1-avgust bilan 4-avgust yonma-yon chizilib,
    // oradagi to'xtash ko'rinmasdi.
    const daily = computeDaily(
      [order({ createdAt: at('2026-08-01T06:00:00Z'), status: 'COMPLETED', totalAmount: 50000 })],
      at('2026-08-01T00:00:00Z'),
      at('2026-08-04T00:00:00Z'),
    );

    expect(daily.map((d) => d.date)).toEqual([
      '2026-08-01',
      '2026-08-02',
      '2026-08-03',
      '2026-08-04',
    ]);
    expect(daily[0]!.orders).toBe(1);
    expect(daily[0]!.revenue).toBe(50000);
    expect(daily[1]!.orders).toBe(0);
  });

  it('kunni O\'zbekiston vaqti bo\'yicha ajratadi', () => {
    // 2-avgust 20:00 UTC = 3-avgust 01:00 Toshkent.
    const daily = computeDaily([order({ createdAt: at('2026-08-02T20:00:00Z') })]);
    expect(daily[0]!.date).toBe('2026-08-03');
  });

  it('davr berilmasa mavjud ma\'lumot chegarasini oladi', () => {
    const daily = computeDaily([
      order({ createdAt: at('2026-08-01T06:00:00Z') }),
      order({ createdAt: at('2026-08-03T06:00:00Z') }),
    ]);

    expect(daily.map((d) => d.date)).toEqual(['2026-08-01', '2026-08-02', '2026-08-03']);
  });

  it('bo\'sh ro\'yxatda bo\'sh natija', () => {
    expect(computeDaily([])).toEqual([]);
  });
});

describe('computeMoney', () => {
  it('faqat tugallangan buyurtmalarni sanaydi', () => {
    const money = computeMoney([
      order({ status: 'COMPLETED', totalAmount: 100000, deliveryFee: 10000 }),
      order({ status: 'COMPLETED', totalAmount: 50000, deliveryFee: 10000 }),
      // Bekor qilingan buyurtma tushumga kirmaydi.
      order({ status: 'CANCELLED', totalAmount: 900000, deliveryFee: 90000 }),
    ]);

    expect(money.completedOrders).toBe(2);
    expect(money.revenue).toBe(150000);
    expect(money.deliveryFees).toBe(20000);
    expect(money.avgOrderValue).toBe(75000);
  });

  it('tugallangan buyurtma bo\'lmasa o\'rtacha chek yo\'q', () => {
    // Nolga bo'lish o'rniga `null` — panel "—" ko'rsatadi.
    expect(computeMoney([order({ status: 'CANCELLED' })]).avgOrderValue).toBeNull();
  });
});

describe('computeCustomerLoyalty', () => {
  it('qaytgan mijozlar ulushini hisoblaydi', () => {
    const loyalty = computeCustomerLoyalty([
      order({ customerId: 'a', status: 'COMPLETED' }),
      order({ customerId: 'a', status: 'COMPLETED' }),
      order({ customerId: 'b', status: 'COMPLETED' }),
      order({ customerId: 'c', status: 'COMPLETED' }),
      order({ customerId: 'd', status: 'COMPLETED' }),
    ]);

    expect(loyalty.activeCustomers).toBe(4);
    expect(loyalty.repeatCustomers).toBe(1);
    expect(loyalty.repeatRate).toBe(25);
    expect(loyalty.ordersPerCustomer).toBe(1.3);
  });

  it('bekor qilingan buyurtma sadoqat hisoblanmaydi', () => {
    const loyalty = computeCustomerLoyalty([
      order({ customerId: 'a', status: 'COMPLETED' }),
      order({ customerId: 'a', status: 'CANCELLED' }),
    ]);

    expect(loyalty.repeatCustomers).toBe(0);
  });

  it('bo\'sh davrda nol qaytaradi', () => {
    const loyalty = computeCustomerLoyalty([]);
    expect(loyalty.activeCustomers).toBe(0);
    expect(loyalty.repeatRate).toBe(0);
  });
});

describe('computeFunnel', () => {
  it('statuslarni oqim tartibida qaytaradi', () => {
    const funnel = computeFunnel([
      order({ status: 'COMPLETED' }),
      order({ status: 'WAITING_FOR_STORE' }),
      order({ status: 'COMPLETED' }),
    ]);

    expect(funnel[0]!.status).toBe('NEW');
    expect(funnel.at(-1)!.status).toBe('CANCELLED');
    expect(funnel.find((f) => f.status === 'COMPLETED')!.count).toBe(2);
    // Bo'sh bosqich ham qatorda qoladi — voronkada uzilish ko'rinsin.
    expect(funnel.find((f) => f.status === 'NEW')!.count).toBe(0);
  });
});

describe('normalizeCancelNote', () => {
  it('erkin yozilgan sababni kesib tashlaydi', () => {
    // Busiz har bir izoh o'z qatorida turardi va jadval foydasiz edi.
    expect(normalizeCancelNote('Admin bekor qildi. Sabab: mijoz javob bermadi')).toBe(
      'Admin bekor qildi',
    );
    expect(normalizeCancelNote('Admin bekor qildi. Sabab: manzil noto\'g\'ri')).toBe(
      'Admin bekor qildi',
    );
  });

  it('sababsiz izohni o\'zgartirmaydi', () => {
    expect(normalizeCancelNote("Do'kon belgilangan vaqtda javob bermadi")).toBe(
      "Do'kon belgilangan vaqtda javob bermadi",
    );
  });

  it('bo\'sh izoh uchun tushunarli matn beradi', () => {
    expect(normalizeCancelNote(null)).toBe("Sabab ko'rsatilmagan");
    expect(normalizeCancelNote('')).toBe("Sabab ko'rsatilmagan");
  });
});
