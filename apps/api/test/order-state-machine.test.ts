import { describe, it, expect } from 'vitest';
import { OrderStatus, RoleName } from '@qorgon/types';
import {
  canTransition,
  isTerminal,
  assertTransition,
  canCustomerCancel,
  canStoreCancel,
} from '../src/modules/orders/order-state-machine';
import { AppError, ErrorCode } from '../src/shared/errors/app-error';

describe('order state machine — ruxsat etilgan o\'tishlar', () => {
  it('normal oqim to\'liq o\'tadi', () => {
    const happyPath: Array<[OrderStatus, OrderStatus]> = [
      [OrderStatus.NEW, OrderStatus.WAITING_FOR_STORE],
      [OrderStatus.WAITING_FOR_STORE, OrderStatus.STORE_ACCEPTED],
      [OrderStatus.STORE_ACCEPTED, OrderStatus.COURIER_ASSIGNED],
      [OrderStatus.COURIER_ASSIGNED, OrderStatus.IN_PROGRESS],
      [OrderStatus.IN_PROGRESS, OrderStatus.COMPLETED],
    ];

    for (const [from, to] of happyPath) {
      expect(canTransition(from, to), `${from} → ${to}`).toBe(true);
    }
  });

  it('kuryer rad etsa do\'konchiga qaytadi', () => {
    expect(canTransition(OrderStatus.COURIER_ASSIGNED, OrderStatus.STORE_ACCEPTED)).toBe(true);
  });

  it('kuryer qabuldan keyin (do\'kondan olishdan oldin) voz kechsa hovuzga qaytadi', () => {
    expect(canTransition(OrderStatus.IN_PROGRESS, OrderStatus.COURIER_SEARCHING)).toBe(true);
  });
});

describe('order state machine — taqiqlangan o\'tishlar', () => {
  it('orqaga qaytish mumkin emas', () => {
    expect(canTransition(OrderStatus.COMPLETED, OrderStatus.IN_PROGRESS)).toBe(false);
    expect(canTransition(OrderStatus.IN_PROGRESS, OrderStatus.STORE_ACCEPTED)).toBe(false);
  });

  it('bosqichlarni sakrab o\'tib bo\'lmaydi', () => {
    expect(canTransition(OrderStatus.WAITING_FOR_STORE, OrderStatus.COMPLETED)).toBe(false);
    expect(canTransition(OrderStatus.STORE_ACCEPTED, OrderStatus.COMPLETED)).toBe(false);
  });

  it('terminal holatlardan chiqib bo\'lmaydi', () => {
    const terminals = [
      OrderStatus.COMPLETED,
      OrderStatus.CANCELLED,
    ];

    for (const status of terminals) {
      expect(isTerminal(status), status).toBe(true);
      expect(canTransition(status, OrderStatus.STORE_ACCEPTED)).toBe(false);
    }
  });
});

describe('order state machine — rol tekshiruvi', () => {
  it('mijoz do\'kon nomidan tasdiqlay olmaydi', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.WAITING_FOR_STORE,
        to: OrderStatus.STORE_ACCEPTED,
        actorRole: RoleName.CUSTOMER,
        orderId: 'o1',
      }),
    ).toThrowError(AppError);
  });

  it('kuryer narx belgilay olmaydi (tasdiqlash do\'konchiniki)', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.WAITING_FOR_STORE,
        to: OrderStatus.STORE_ACCEPTED,
        actorRole: RoleName.COURIER,
        orderId: 'o1',
      }),
    ).toThrowError(AppError);
  });

  it('do\'konchi kuryer o\'rniga buyurtmani qabul qila olmaydi', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.COURIER_ASSIGNED,
        to: OrderStatus.IN_PROGRESS,
        actorRole: RoleName.STORE_OWNER,
        orderId: 'o1',
      }),
    ).toThrowError(AppError);
  });

  it('COMPLETED kuryer tomonidan yoki server o\'tishi orqali ruxsat etiladi', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.IN_PROGRESS,
        to: OrderStatus.COMPLETED,
        actorRole: RoleName.COURIER,
        orderId: 'o1',
      }),
    ).not.toThrow();

    expect(() =>
      assertTransition({
        from: OrderStatus.IN_PROGRESS,
        to: OrderStatus.COMPLETED,
        actorRole: RoleName.CUSTOMER,
        orderId: 'o1',
      }),
    ).toThrowError(AppError);
  });

  it('kuryer o\'z buyurtmasidan voz kechib hovuzga qaytara oladi (IN_PROGRESS dan)', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.IN_PROGRESS,
        to: OrderStatus.COURIER_SEARCHING,
        actorRole: RoleName.COURIER,
        orderId: 'o1',
      }),
    ).not.toThrow();
  });

  it('kuryer COURIER_SEARCHING ga faqat IN_PROGRESS dan o\'tkaza oladi (guard)', () => {
    // Do'konchining "kuryer chaqirish" bosqichini (STORE_ACCEPTED dan)
    // kuryer o'zi bajara olmaydi.
    expect(() =>
      assertTransition({
        from: OrderStatus.STORE_ACCEPTED,
        to: OrderStatus.COURIER_SEARCHING,
        actorRole: RoleName.COURIER,
        orderId: 'o1',
      }),
    ).toThrowError(AppError);
  });

  it('server o\'tishi (actorRole yo\'q) ruxsat etiladi', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.WAITING_FOR_STORE,
        to: OrderStatus.CANCELLED,
        orderId: 'o1',
      }),
    ).not.toThrow();
  });

  it('to\'g\'ri rol o\'tadi', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.WAITING_FOR_STORE,
        to: OrderStatus.STORE_ACCEPTED,
        actorRole: RoleName.STORE_OWNER,
        orderId: 'o1',
      }),
    ).not.toThrow();
  });

  it('noto\'g\'ri o\'tish INVALID_ORDER_TRANSITION kodi bilan', () => {
    try {
      assertTransition({
        from: OrderStatus.COMPLETED,
        to: OrderStatus.WAITING_FOR_STORE,
        orderId: 'o1',
      });
      expect.unreachable();
    } catch (e) {
      expect((e as AppError).code).toBe(ErrorCode.INVALID_ORDER_TRANSITION);
      expect((e as AppError).statusCode).toBe(409);
    }
  });
});

describe('mijoz bekor qilish oynasi', () => {
  it('do\'kon summani kiritgunga qadar bekor qila oladi', () => {
    expect(canCustomerCancel({ status: OrderStatus.NEW, subtotalAmount: '0' })).toBe(true);
    expect(canCustomerCancel({ status: OrderStatus.WAITING_FOR_STORE, subtotalAmount: '0' })).toBe(
      true,
    );
  });

  /**
   * Qabul qilish endi DARHOL bo'ladi (summasiz). Agar oyna shu yerda
   * yopilsa, bexosdan berilgan buyurtma bir necha soniyada bekor
   * qilib bo'lmaydigan holatga o'tib ketadi — mijozlarning shikoyati
   * aynan shundan edi.
   */
  it('do\'kon qabul qilgan, lekin summa kiritmagan bo\'lsa — hali bekor qila oladi', () => {
    expect(canCustomerCancel({ status: OrderStatus.STORE_ACCEPTED, subtotalAmount: '0' })).toBe(
      true,
    );
  });

  it('summa kiritilgandan keyin bekor qila olmaydi', () => {
    expect(
      canCustomerCancel({ status: OrderStatus.STORE_ACCEPTED, subtotalAmount: '60000' }),
    ).toBe(false);
    expect(canCustomerCancel({ status: OrderStatus.COURIER_SEARCHING, subtotalAmount: '60000' })).toBe(
      false,
    );
    expect(canCustomerCancel({ status: OrderStatus.COURIER_ASSIGNED, subtotalAmount: '60000' })).toBe(
      false,
    );
    expect(canCustomerCancel({ status: OrderStatus.IN_PROGRESS, subtotalAmount: '60000' })).toBe(
      false,
    );
  });

  /**
   * Kuryer topilmasa buyurtma STATUSI STORE_ACCEPTED ga QAYTADI —
   * lekin summa allaqachon kiritilgan. Faqat statusga qarasak, oyna
   * shu yerda noto'g'ri qayta ochilib qolardi.
   */
  it('kuryer topilmay STORE_ACCEPTED ga qaytgan buyurtma bekor qilinmaydi', () => {
    expect(
      canCustomerCancel({ status: OrderStatus.STORE_ACCEPTED, subtotalAmount: '75000' }),
    ).toBe(false);
  });
});

/**
 * Do'kon buyurtmani tasdiqlagandan KEYIN ham to'xtata olishi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Amaliyotda buyurtma ikki sababdan tasdiqlangandan keyin to'xtaydi:
 *  kuryer topilmaydi, yoki mijoz qo'ng'iroq qilib voz kechadi. Ikkala
 *  holatda ham do'konchi buyurtmani sabab bilan bekor qiladi.
 *
 *  Bu o'tishlar jadvalda bor, lekin ular UI'da yangi ochilgani uchun
 *  bexosdan olib tashlanishi mumkin — o'shanda do'konchi buyurtmani
 *  to'xtatolmay qoladi va u ro'yxatda abadiy osilib turadi.
 * ══════════════════════════════════════════════════════════════════════
 */
describe('do\'kon jarayondagi buyurtmani bekor qilishi (summagacha)', () => {
  const activeStages = [
    OrderStatus.STORE_ACCEPTED,
    OrderStatus.COURIER_SEARCHING,
    OrderStatus.COURIER_ASSIGNED,
    OrderStatus.IN_PROGRESS,
  ];

  it('har qanday faol bosqichdan bekor qilish status o\'tishi mumkin', () => {
    for (const from of activeStages) {
      expect(canTransition(from, OrderStatus.CANCELLED), from).toBe(true);
    }
  });

  it('do\'kon summani kiritgunga qadar bekor qila oladi', () => {
    expect(canStoreCancel({ status: OrderStatus.WAITING_FOR_STORE, subtotalAmount: null })).toBe(true);
    expect(canStoreCancel({ status: OrderStatus.STORE_ACCEPTED, subtotalAmount: '0' })).toBe(true);
  });

  it('do\'kon summani kiritgandan so\'ng bekor qila olmaydi', () => {
    expect(canStoreCancel({ status: OrderStatus.STORE_ACCEPTED, subtotalAmount: '50000' })).toBe(false);
    expect(canStoreCancel({ status: OrderStatus.COURIER_SEARCHING, subtotalAmount: '50000' })).toBe(false);
    expect(canStoreCancel({ status: OrderStatus.COURIER_ASSIGNED, subtotalAmount: '50000' })).toBe(false);
    expect(canStoreCancel({ status: OrderStatus.IN_PROGRESS, subtotalAmount: '50000' })).toBe(false);
  });

  it('do\'kon egasi bu o\'tishni bajara oladi', () => {
    for (const from of activeStages) {
      expect(() =>
        assertTransition({
          from,
          to: OrderStatus.CANCELLED,
          actorRole: RoleName.STORE_OWNER,
          orderId: 'o1',
        }),
      ).not.toThrow();
    }
  });

  it('yakunlangan buyurtmani bekor qilib bo\'lmaydi', () => {
    expect(() =>
      assertTransition({
        from: OrderStatus.COMPLETED,
        to: OrderStatus.CANCELLED,
        actorRole: RoleName.STORE_OWNER,
        orderId: 'o1',
      }),
    ).toThrow();
  });
});
