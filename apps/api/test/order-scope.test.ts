import { describe, it, expect } from 'vitest';
import { OrderStatus, RoleName } from '@qorgon/types';
import { buildScopedWhere } from '../src/modules/orders/order.scope';

/**
 * Qamrov filtri — kim qaysi buyurtmalarni ro'yxatlab oladi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Ilgari qidiruv (`search`) berilganda `where.OR` to'g'ridan-to'g'ri
 *  qayta yozilardi. KURYER uchun qamrov aynan `where.OR` da yashaydi
 *  (o'z buyurtmalari YOKI mahalladagi qidirilayotgan buyurtmalar) —
 *  natijada qidiruv qamrovni o'chirib, kuryer BEGONA mahalladagi
 *  buyurtmalarni (manzil, do'kon, summa) ko'rib qolardi.
 *
 *  Bu test o'sha regressiyani qaytib kelishidan qo'riqlaydi: qidiruv
 *  bilan ham kuryer qamrovi saqlanishi SHART.
 * ══════════════════════════════════════════════════════════════════════
 */

function courierAuth(): any {
  return {
    userId: 'user-courier',
    activeRole: {
      role: RoleName.COURIER,
      neighborhoodId: 'nbhd-1',
      storeId: null,
      courierId: 'courier-1',
    },
  };
}

describe('buildScopedWhere — qamrov qidiruv bilan buzilmasin', () => {
  it('KURYER: qidiruvsiz — qamrov OR (o\'z buyurtmalari + mahalla qidiruvi)', () => {
    const where = buildScopedWhere(courierAuth(), {} as any);
    expect(where.OR).toEqual([
      { courierId: 'courier-1' },
      { status: OrderStatus.COURIER_SEARCHING, neighborhoodId: 'nbhd-1' },
    ]);
    expect(where.AND).toBeUndefined();
  });

  it('KURYER: band bo\'lsa — faqat o\'z buyurtmalari, yangi takliflar yo\'q', () => {
    const where = buildScopedWhere(courierAuth(), {} as any, {
      courierHasActiveOrder: true,
    });

    // Band kuryer COURIER_SEARCHING takliflarni KO'RMAYDI — OR yo'q,
    // faqat o'z buyurtmalari (courierId).
    expect(where.courierId).toBe('courier-1');
    expect(where.OR).toBeUndefined();
  });

  it('KURYER: band + qidiruv — qamrov (courierId) qidiruv bilan yo\'qolmaydi', () => {
    const where = buildScopedWhere(courierAuth(), { search: '99' } as any, {
      courierHasActiveOrder: true,
    });

    // Qamrov `courierId` alohida kalitda saqlanadi; qidiruv OR unga
    // AND bo'lib qo'shiladi — begona buyurtma qidiruv orqali chiqmaydi.
    expect(where.courierId).toBe('courier-1');
    expect(where.OR).toEqual([
      { orderCode: { startsWith: '99' } },
      { customer: { firstName: { contains: '99', mode: 'insensitive' } } },
      { customer: { phoneNumber: { contains: '99' } } },
    ]);
  });

  it('KURYER: qidiruv bilan — qamrov OR o\'chib ketmaydi, AND ichida saqlanadi', () => {
    const where = buildScopedWhere(courierAuth(), { search: '99' } as any);

    // Qidiruv endi to'g'ridan-to'g'ri where.OR ni ALMASHTIRMAYDI.
    expect(where.OR).toBeUndefined();

    // Qamrov OR va qidiruv OR — ikkalasi AND orqali birlashgan.
    expect(where.AND).toHaveLength(2);
    const [scope, search] = where.AND as any[];

    expect(scope.OR).toEqual([
      { courierId: 'courier-1' },
      { status: OrderStatus.COURIER_SEARCHING, neighborhoodId: 'nbhd-1' },
    ]);
    // Qidiruv sharti ham mavjud, lekin qamrovdan TASHQARIDA emas.
    expect(search.OR).toEqual([
      { orderCode: { startsWith: '99' } },
      { customer: { firstName: { contains: '99', mode: 'insensitive' } } },
      { customer: { phoneNumber: { contains: '99' } } },
    ]);
  });

  it('MIJOZ: qidiruv bilan — customerId qamrovi (alohida kalit) saqlanadi', () => {
    const auth: any = {
      userId: 'user-customer',
      activeRole: { role: RoleName.CUSTOMER, neighborhoodId: null, storeId: null, courierId: null },
    };
    const where = buildScopedWhere(auth, { search: '99' } as any);

    // Qamrov `customerId` alohida kalitda — u AND bo'lib qidiruv bilan qo'shiladi.
    expect(where.customerId).toBe('user-customer');
    expect(where.OR).toBeDefined();
  });

  it('DO\'KON: qidiruv bilan — storeId qamrovi saqlanadi', () => {
    const auth: any = {
      userId: 'user-store',
      activeRole: { role: RoleName.STORE_OWNER, neighborhoodId: 'nbhd-1', storeId: 'store-1', courierId: null },
    };
    const where = buildScopedWhere(auth, { search: '99' } as any);

    expect(where.storeId).toBe('store-1');
    expect(where.OR).toBeDefined();
  });
});
