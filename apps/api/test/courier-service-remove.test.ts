import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { OrderStatus, RoleName, UserRoleStatus } from '@qorgon/types';
import { CourierService } from '../src/modules/couriers/courier.service';
import { AppError } from '../src/shared/errors/app-error';

/**
 * `CourierService.remove()` — ikki bosqichli o'chirish.
 *
 * Asosiy regressiya: buyurtmasi bor kuryer `force = true` bilan ham
 * o'chmasdi — tekshiruv `force` dan OLDIN turardi. Amalda ishlagan har
 * qanday kuryerda buyurtma bo'ladi, ya'ni ularni umuman o'chirib
 * bo'lmasdi va admin panel foydasiz tasdiq oynasini ko'rsatardi.
 *
 * Do'kon o'chirishdan FARQI: buyurtmalar o'chirilmaydi. Ular mijoz va
 * do'konga ham tegishli — `Order.courierId` FK'da `SetNull`, ya'ni
 * yozuv qoladi, faqat kuryeri bo'shaydi.
 */

interface Options {
  orderCount?: number;
  activeOrders?: Array<{ id: string; status: OrderStatus }>;
  txCount?: number;
  balanceAmount?: string | null;
}

function buildService(opts: Options = {}) {
  const { orderCount = 0, activeOrders = [], txCount = 0, balanceAmount = '0' } = opts;

  const courierRow = {
    id: 'courier-1',
    fullName: 'Test Kuryer',
    neighborhoodId: 'nbhd-1',
    balance:
      balanceAmount === null
        ? null
        : { id: 'balance-1', amount: new Prisma.Decimal(balanceAmount) },
  };

  const tx: any = {
    order: { update: vi.fn().mockResolvedValue({}) },
    orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-customer' }) },
    userRole: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    balanceTransaction: { deleteMany: vi.fn().mockResolvedValue({ count: txCount }) },
    balance: { delete: vi.fn().mockResolvedValue({}) },
    courier: { delete: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };

  const prisma: any = {
    courier: { findUnique: vi.fn().mockResolvedValue(courierRow) },
    order: {
      count: vi.fn().mockResolvedValue(orderCount),
      findMany: vi.fn().mockResolvedValue(activeOrders),
    },
    balanceTransaction: { count: vi.fn().mockResolvedValue(txCount) },
    $transaction: vi.fn(async (cb: any) => cb(tx)),
  };

  return { service: new CourierService(prisma), prisma, tx };
}

function mockAuth(role: RoleName, neighborhoodId: string | null = 'nbhd-1'): any {
  return { userId: 'admin-1', activeRole: { role, neighborhoodId } };
}

describe('CourierService.remove', () => {
  it('toza kuryer force\'siz o\'chadi', async () => {
    const { service, tx } = buildService();

    const result = await service.remove(mockAuth(RoleName.ADMIN), 'courier-1');

    expect(result).toEqual({ id: 'courier-1' });
    expect(tx.courier.delete).toHaveBeenCalledWith({ where: { id: 'courier-1' } });
    // Toza o'chirishda audit yozuvi kerak emas — yo'qotilgan narsa yo'q.
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('buyurtmasi bor kuryer force\'siz o\'chmaydi va xabarda son ko\'rinadi', async () => {
    const { service, tx } = buildService({ orderCount: 12 });

    await expect(service.remove(mockAuth(RoleName.ADMIN), 'courier-1')).rejects.toThrow(AppError);
    await expect(
      service.remove(mockAuth(RoleName.ADMIN), 'courier-1'),
    ).rejects.toThrow(/12 ta buyurtma/);

    expect(tx.courier.delete).not.toHaveBeenCalled();
  });

  it('BU REGRESSIYA: buyurtmasi bor kuryer force bilan O\'CHADI', async () => {
    const { service, tx } = buildService({ orderCount: 12, txCount: 4 });

    const result = await service.remove(mockAuth(RoleName.ADMIN), 'courier-1', true);

    expect(result).toEqual({ id: 'courier-1' });
    expect(tx.courier.delete).toHaveBeenCalledWith({ where: { id: 'courier-1' } });
  });

  it('buyurtmalar O\'CHIRILMAYDI — ular mijoz va do\'konga ham tegishli', async () => {
    const { service, tx } = buildService({ orderCount: 12 });

    await service.remove(mockAuth(RoleName.ADMIN), 'courier-1', true);

    // `Order.courierId` FK'da SetNull — kuryer o'chishi bilan yozuv
    // kuryersiz qoladi, o'chib ketmaydi.
    expect(tx.order.update).not.toHaveBeenCalled();
  });

  it('yakunlanmagan buyurtma do\'konga qaytariladi, tarixga yozuv qo\'shiladi', async () => {
    const { service, tx } = buildService({
      orderCount: 3,
      activeOrders: [{ id: 'order-1', status: OrderStatus.IN_PROGRESS }],
    });

    await service.remove(mockAuth(RoleName.ADMIN), 'courier-1', true);

    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      data: {
        status: OrderStatus.STORE_ACCEPTED,
        courierId: null,
        expiresAt: null,
        courierSearchFailedAt: null,
      },
    });

    expect(tx.orderStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        orderId: 'order-1',
        fromStatus: OrderStatus.IN_PROGRESS,
        toStatus: OrderStatus.STORE_ACCEPTED,
        changedByUserId: 'admin-1',
      }),
    });
  });

  it('kuryerning roli MIJOZGA qaytadi — kuryersiz COURIER qolmasin', async () => {
    const { service, tx } = buildService();

    await service.remove(mockAuth(RoleName.ADMIN), 'courier-1');

    expect(tx.userRole.updateMany).toHaveBeenCalledWith({
      where: { courierId: 'courier-1' },
      data: {
        roleId: 'role-customer',
        courierId: null,
        status: UserRoleStatus.ACTIVE,
        suspendedAt: null,
      },
    });
  });

  it('musbat balans force\'siz to\'sadi, force bilan o\'tadi va auditga yoziladi', async () => {
    const blocked = buildService({ balanceAmount: '50000' });
    await expect(
      blocked.service.remove(mockAuth(RoleName.ADMIN), 'courier-1'),
    ).rejects.toThrow(/50000 so'mlik balans/);

    const forced = buildService({ balanceAmount: '50000', txCount: 2 });
    await forced.service.remove(mockAuth(RoleName.ADMIN), 'courier-1', true);

    expect(forced.tx.balance.delete).toHaveBeenCalledWith({ where: { id: 'balance-1' } });
    expect(forced.tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'COURIER_FORCE_DELETED',
        entityId: 'courier-1',
        actorUserId: 'admin-1',
      }),
    });
  });

  it('SUPER_ADMIN begona mahalladagi kuryerni o\'chira olmaydi', async () => {
    const { service, tx } = buildService();

    await expect(
      service.remove(mockAuth(RoleName.SUPER_ADMIN, 'boshqa-mahalla'), 'courier-1', true),
    ).rejects.toThrow(/o'z mahallangizdagi/);

    expect(tx.courier.delete).not.toHaveBeenCalled();
  });

  it('kuryer bo\'lmasa 404', async () => {
    const { service, prisma } = buildService();
    prisma.courier.findUnique.mockResolvedValue(null);

    await expect(
      service.remove(mockAuth(RoleName.ADMIN), 'yo-q', true),
    ).rejects.toThrow(/topilmadi/);
  });
});
