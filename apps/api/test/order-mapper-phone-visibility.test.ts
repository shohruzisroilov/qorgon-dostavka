import { describe, it, expect } from 'vitest';
import { OrderStatus, RoleName } from '@qorgon/types';
import { toOrderDto } from '../src/modules/orders/order.mapper';

/**
 * Do'kon telefonining mijozga ko'rinishi — buyurtma holatiga bog'liq.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Oqim shunday: mijoz do'konga so'rov yuboradi, DO'KON mijozga
 *  qo'ng'iroq qiladi (aksincha emas). Shuning uchun mijoz do'kon
 *  telefonini buyurtma hali javob kutayotgan bo'lsa ko'rmasligi
 *  kerak — aks holda mijoz o'zi qo'ng'iroq qilib, do'konchini
 *  chalg'itishi mumkin.
 *
 *  Boshqa rollar (do'konning o'zi, kuryer, admin) uchun bu cheklov
 *  yo'q — ular har doim do'kon telefonini ko'radi.
 * ══════════════════════════════════════════════════════════════════════
 */

const decimal = (v: string) => ({ toString: () => v }) as any;

function buildOrder(status: OrderStatus): any {
  return {
    id: 'order-1',
    orderCode: '123456',
    status,
    storeId: 'store-1',
    neighborhoodId: 'nbhd-1',
    customerId: 'customer-1',
    courierId: null,
    subtotalAmount: decimal('0'),
    deliveryFee: decimal('0'),
    totalAmount: decimal('0'),
    deliveryAddress: null,
    customerNote: null,
    createdAt: new Date(),
    expiresAt: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
    store: { id: 'store-1', name: 'Test Store', phoneNumber: '+998901234567' },
    courier: null,
    customer: { id: 'customer-1', firstName: 'John', lastName: 'Doe', phoneNumber: '+998907654321' },
  };
}

function customerAuth(): any {
  return {
    userId: 'customer-1',
    activeRole: { role: RoleName.CUSTOMER, neighborhoodId: 'nbhd-1' },
  };
}

describe('toOrderDto — do\'kon telefoni mijozga', () => {
  it('WAITING_FOR_STORE bo\'lsa — YASHIRIN', () => {
    const dto = toOrderDto(buildOrder(OrderStatus.WAITING_FOR_STORE), customerAuth());
    expect(dto.storePhone).toBeNull();
  });

  it('NEW bo\'lsa — YASHIRIN', () => {
    const dto = toOrderDto(buildOrder(OrderStatus.NEW), customerAuth());
    expect(dto.storePhone).toBeNull();
  });

  it('STORE_ACCEPTED bo\'lgach — KO\'RINADI', () => {
    const dto = toOrderDto(buildOrder(OrderStatus.STORE_ACCEPTED), customerAuth());
    expect(dto.storePhone).toBe('+998901234567');
  });

  it('IN_PROGRESS bo\'lsa ham — KO\'RINADI', () => {
    const dto = toOrderDto(buildOrder(OrderStatus.IN_PROGRESS), customerAuth());
    expect(dto.storePhone).toBe('+998901234567');
  });

  it('COMPLETED (yakunlangan buyurtma tarixda) bo\'lsa — do\'kon va kuryer nomeri YASHIRILADI', () => {
    const order = {
      ...buildOrder(OrderStatus.COMPLETED),
      courier: { id: 'courier-1', fullName: 'Courier Test', phoneNumber: '+998991112233' },
    };
    const dto = toOrderDto(order, customerAuth());
    expect(dto.storePhone).toBeNull();
    expect(dto.courierPhone).toBeNull();
  });

  it('CANCELLED (bekor bo\'lgan buyurtma tarixda) bo\'lsa — do\'kon va kuryer nomeri YASHIRILADI', () => {
    const order = {
      ...buildOrder(OrderStatus.CANCELLED),
      courier: { id: 'courier-1', fullName: 'Courier Test', phoneNumber: '+998991112233' },
    };
    const dto = toOrderDto(order, customerAuth());
    expect(dto.storePhone).toBeNull();
    expect(dto.courierPhone).toBeNull();
  });

  it('auth berilmasa (server ichki chaqiruvi) — hech narsa yashirmaydi', () => {
    const dto = toOrderDto(buildOrder(OrderStatus.WAITING_FOR_STORE));
    expect(dto.storePhone).toBe('+998901234567');
  });

  it('do\'kon egasi uchun har doim ko\'rinadi (mijoz cheklovi tatbiq etilmaydi)', () => {
    const auth: any = {
      userId: 'store-owner-1',
      activeRole: { role: RoleName.STORE_OWNER, storeId: 'store-1', neighborhoodId: 'nbhd-1' },
    };
    const dto = toOrderDto(buildOrder(OrderStatus.WAITING_FOR_STORE), auth);
    expect(dto.storePhone).toBe('+998901234567');
  });
});
