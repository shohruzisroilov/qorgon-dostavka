import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { OrderStatus, RoleName, UserRoleStatus } from '@qorgon/types';
import { StoreService } from '../src/modules/stores/store.service';
import { AppError } from '../src/shared/errors/app-error';

/**
 * `StoreService.remove()` — ikki bosqichli o'chirish.
 *
 * Asosiy regressiya: ilgari buyurtmasi bor do'kon `force = true` bilan
 * ham o'chmasdi — tekshiruv `force` dan oldin turardi va admin panel
 * foydasiz tasdiq oynasini ko'rsatardi. Shu sababli quyidagi testlar
 * "force hamma to'siqni oshib o'tadi" qoidasini qotirib qo'yadi.
 */

interface Options {
  orderCount?: number;
  activeOrderCount?: number;
  txCount?: number;
  balanceAmount?: string | null;
}

function buildService(opts: Options = {}) {
  const {
    orderCount = 0,
    activeOrderCount = 0,
    txCount = 0,
    balanceAmount = '0',
  } = opts;

  const storeRow = {
    id: 'store-1',
    name: 'Test Store',
    neighborhoodId: 'nbhd-1',
    imageUrl: '/uploads/stores/old.jpg',
    balance:
      balanceAmount === null
        ? null
        : { id: 'balance-1', amount: new Prisma.Decimal(balanceAmount) },
  };

  const tx: any = {
    role: { findUnique: vi.fn().mockResolvedValue({ id: 'role-customer' }) },
    userRole: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    order: { deleteMany: vi.fn().mockResolvedValue({ count: orderCount }) },
    balanceTransaction: { deleteMany: vi.fn().mockResolvedValue({ count: txCount }) },
    balance: { delete: vi.fn().mockResolvedValue({}) },
    store: { delete: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
  };

  const prisma: any = {
    store: { findUnique: vi.fn().mockResolvedValue(storeRow) },
    // Birinchi chaqiruv — jami buyurtma, ikkinchisi — faqat faollari.
    order: {
      count: vi.fn(async ({ where }: any) =>
        where.status ? activeOrderCount : orderCount,
      ),
    },
    balanceTransaction: { count: vi.fn().mockResolvedValue(txCount) },
    $transaction: vi.fn(async (cb: any) => cb(tx)),
  };

  const storeImageService: any = { remove: vi.fn().mockResolvedValue(undefined) };

  const service = new StoreService(prisma, {} as any, storeImageService);
  return { service, prisma, tx, storeImageService };
}

function mockAuth(role: RoleName, neighborhoodId: string | null = 'nbhd-1'): any {
  return { userId: 'admin-1', activeRole: { role, neighborhoodId } };
}

describe('StoreService.remove', () => {
  it('toza do\'kon force\'siz o\'chadi', async () => {
    const { service, tx, storeImageService } = buildService();

    const result = await service.remove(mockAuth(RoleName.ADMIN), 'store-1');

    expect(result).toEqual({ id: 'store-1' });
    expect(tx.store.delete).toHaveBeenCalledWith({ where: { id: 'store-1' } });
    // Force emas — buyurtma ham, rol ham tegilmaydi.
    expect(tx.order.deleteMany).not.toHaveBeenCalled();
    expect(tx.userRole.updateMany).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
    expect(storeImageService.remove).toHaveBeenCalledWith('/uploads/stores/old.jpg');
  });

  it('buyurtmasi bor do\'kon force\'siz o\'chmaydi — xabarda sonlar bo\'ladi', async () => {
    const { service, tx } = buildService({ orderCount: 42, activeOrderCount: 2 });

    await expect(service.remove(mockAuth(RoleName.ADMIN), 'store-1')).rejects.toThrow(
      /42 ta buyurtma \(2 tasi hali yakunlanmagan\)/,
    );
    expect(tx.store.delete).not.toHaveBeenCalled();
  });

  it('to\'siqlar bitta xabarda yig\'iladi (buyurtma + balans + harakat)', async () => {
    const { service } = buildService({ orderCount: 3, txCount: 5, balanceAmount: '12000' });

    await expect(service.remove(mockAuth(RoleName.ADMIN), 'store-1')).rejects.toThrow(
      /3 ta buyurtma, 12000 so'mlik balans, 5 ta balans harakati/,
    );
  });

  it('force=true — buyurtmalar, balans va do\'kon birga o\'chadi', async () => {
    const { service, tx } = buildService({ orderCount: 42, activeOrderCount: 2, txCount: 5 });

    const result = await service.remove(mockAuth(RoleName.ADMIN), 'store-1', true);

    expect(result).toEqual({ id: 'store-1' });
    expect(tx.order.deleteMany).toHaveBeenCalledWith({ where: { storeId: 'store-1' } });
    expect(tx.balanceTransaction.deleteMany).toHaveBeenCalledWith({
      where: { balanceId: 'balance-1' },
    });
    expect(tx.balance.delete).toHaveBeenCalledWith({ where: { id: 'balance-1' } });
    expect(tx.store.delete).toHaveBeenCalledWith({ where: { id: 'store-1' } });
  });

  it('force=true — buyurtmalar do\'kondan OLDIN o\'chadi (FK Restrict)', async () => {
    const { service, tx } = buildService({ orderCount: 7 });

    await service.remove(mockAuth(RoleName.ADMIN), 'store-1', true);

    expect(tx.order.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.store.delete.mock.invocationCallOrder[0],
    );
  });

  it('force=true — do\'kon egasi mijozga qaytariladi', async () => {
    const { service, tx } = buildService({ orderCount: 1 });

    await service.remove(mockAuth(RoleName.ADMIN), 'store-1', true);

    expect(tx.userRole.updateMany).toHaveBeenCalledWith({
      where: { storeId: 'store-1' },
      data: {
        roleId: 'role-customer',
        storeId: null,
        status: UserRoleStatus.ACTIVE,
        suspendedAt: null,
      },
    });
  });

  it('force=true — audit jurnaliga yozib qo\'yadi', async () => {
    const { service, tx } = buildService({ orderCount: 42, activeOrderCount: 2, txCount: 5, balanceAmount: '-3000' });

    await service.remove(mockAuth(RoleName.ADMIN), 'store-1', true);

    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorUserId: 'admin-1',
        action: 'STORE_FORCE_DELETED',
        entityType: 'Store',
        entityId: 'store-1',
        neighborhoodId: 'nbhd-1',
        metadata: expect.objectContaining({
          name: 'Test Store',
          orderCount: 42,
          activeOrderCount: 2,
          balanceTransactionCount: 5,
          balanceAmount: '-3000',
        }),
      }),
    });
  });

  it('faol buyurtmalar faqat faol statuslar bo\'yicha sanaladi', async () => {
    const { service, prisma } = buildService({ orderCount: 2, activeOrderCount: 1 });

    await expect(service.remove(mockAuth(RoleName.ADMIN), 'store-1')).rejects.toThrow(AppError);

    const activeCall = prisma.order.count.mock.calls.find((c: any[]) => c[0]?.where?.status);
    expect(activeCall[0].where.status.in).toContain(OrderStatus.NEW);
    expect(activeCall[0].where.status.in).not.toContain(OrderStatus.COMPLETED);
  });

  it('SUPER_ADMIN boshqa mahalladagi do\'konni force bilan ham o\'chira olmaydi', async () => {
    const { service, tx } = buildService();

    await expect(
      service.remove(mockAuth(RoleName.SUPER_ADMIN, 'boshqa-mahalla'), 'store-1', true),
    ).rejects.toThrow(AppError);
    expect(tx.store.delete).not.toHaveBeenCalled();
  });

  it('STORE_OWNER o\'z do\'konini o\'chira olmaydi', async () => {
    const { service, tx } = buildService();

    await expect(service.remove(mockAuth(RoleName.STORE_OWNER), 'store-1', true)).rejects.toThrow(
      AppError,
    );
    expect(tx.store.delete).not.toHaveBeenCalled();
  });

  it('mavjud bo\'lmagan do\'kon uchun 404', async () => {
    const { service, prisma } = buildService();
    prisma.store.findUnique.mockResolvedValue(null);

    await expect(service.remove(mockAuth(RoleName.ADMIN), 'yo\'q', true)).rejects.toThrow(AppError);
  });
});
