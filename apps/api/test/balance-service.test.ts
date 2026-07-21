import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { RoleName, UserRoleStatus } from '@qorgon/types';
import { BalanceService } from '../src/modules/balances/balance.service';
import { AppError, ErrorCode } from '../src/shared/errors/app-error';

function mockAuth(role: RoleName, neighborhoodId: string | null = 'n1'): any {
  return {
    userId: 'admin-user-id',
    telegramId: 123456789n,
    activeRole: {
      userRoleId: 'role-1',
      role,
      status: UserRoleStatus.ACTIVE,
      neighborhoodId,
      storeId: null,
      courierId: null,
    },
  };
}

/**
 * Bu testlar huquq qoidalarini tekshiradi, real-time'ni emas — shuning
 * uchun publisher hech narsa qilmaydigan qo'g'irchoq bilan almashtiriladi.
 */
function realtimeStub(): any {
  return { balanceChanged: () => {} };
}

describe('BalanceService - adjustBalance rules', () => {
  it('prevents non-admins from performing adjustments', async () => {
    const prisma: any = {};
    const settingsService: any = {};
    const auditService: any = {};
    const service = new BalanceService(prisma, settingsService, auditService, realtimeStub());
    const auth = mockAuth(RoleName.CUSTOMER);

    await expect(
      service.adjustBalance(auth, 'balance-id', {
        amount: '10000',
        type: 'ADMIN_ADJUSTMENT',
        direction: 'CREDIT',
      }),
    ).rejects.toThrowError(/ruxsati yo'q/);
  });

  it('SUPER_ADMIN o\'z mahallasidagi balansni o\'zgartira oladi', async () => {
    const balanceData = {
      id: 'b1',
      amount: new Prisma.Decimal('50000'),
      currency: 'UZS',
      storeId: 's1',
      courierId: null,
      store: { id: 's1', name: 'Super Store', neighborhoodId: 'n1' },
      courier: null,
    };

    const prisma: any = {
      balance: {
        findUnique: vi.fn().mockResolvedValue(balanceData),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          ...balanceData,
          amount: new Prisma.Decimal('60000'),
          updatedAt: new Date(),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      balanceTransaction: {
        create: vi.fn().mockResolvedValue({ id: 'tx-1' }),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const settingsService: any = {
      getDecimalString: vi.fn().mockResolvedValue('10000'),
    };
    const auditService: any = {
      fromAuth: vi.fn().mockReturnValue({}),
      write: vi.fn().mockResolvedValue(undefined),
    };

    const service = new BalanceService(prisma, settingsService, auditService, realtimeStub());
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'n1');

    const result = await service.adjustBalance(auth, 'b1', {
      amount: '10000',
      type: 'ADMIN_ADJUSTMENT',
      direction: 'CREDIT',
      note: 'Bonus added',
    });

    expect(prisma.balance.findUnique).toHaveBeenCalledWith({
      where: { id: 'b1' },
      include: expect.any(Object),
    });
    expect(result.balance.amount).toBe('60000');
  });

  /**
   * REGRESSIYA: bu shart ilgari TESKARI edi.
   *
   * Tekshiruv `role === ADMIN` da bajarilardi, ya'ni:
   *   - SUPER_ADMIN uni butunlay chetlab o'tib, ISTALGAN mahalladagi
   *     balansni o'zgartira olardi;
   *   - ADMIN esa hech qaysisini — uning `neighborhoodId` si har doim
   *     `null` (DB trigger buni majburlaydi), demak shart doim buzilardi.
   *
   * Gap pul haqida, shuning uchun ikkala yo'nalish ham qulflab qo'yildi.
   */
  it('SUPER_ADMIN boshqa mahalladagi balansga TEGOLMAYDI', async () => {
    const balanceData = {
      id: 'b1',
      amount: new Prisma.Decimal('50000'),
      currency: 'UZS',
      storeId: 's1',
      courierId: null,
      store: { id: 's1', name: 'Super Store', neighborhoodId: 'other-neighborhood' },
      courier: null,
    };

    const prisma: any = {
      balance: { findUnique: vi.fn().mockResolvedValue(balanceData) },
    };

    const service = new BalanceService(prisma, {} as any, {} as any, realtimeStub());
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'n1');

    await expect(
      service.adjustBalance(auth, 'b1', {
        amount: '10000',
        type: 'ADMIN_ADJUSTMENT',
        direction: 'CREDIT',
      }),
    ).rejects.toMatchObject({ code: ErrorCode.OUT_OF_SCOPE });
  });

  it('ADMIN istalgan mahalladagi balansni o\'zgartira oladi', async () => {
    const balanceData = {
      id: 'b1',
      amount: new Prisma.Decimal('50000'),
      currency: 'UZS',
      storeId: 's1',
      courierId: null,
      store: { id: 's1', name: 'Super Store', neighborhoodId: 'boshqa-mahalla' },
      courier: null,
    };

    const prisma: any = {
      balance: {
        findUnique: vi.fn().mockResolvedValue(balanceData),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          ...balanceData,
          amount: new Prisma.Decimal('60000'),
          updatedAt: new Date(),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      balanceTransaction: { create: vi.fn().mockResolvedValue({ id: 'tx-1' }) },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn().mockImplementation((cb: any) => cb(prisma)),
    };

    const settingsService: any = { getDecimalString: vi.fn().mockResolvedValue('10000') };
    const auditService: any = {
      fromAuth: vi.fn().mockReturnValue({}),
      write: vi.fn().mockResolvedValue(undefined),
    };

    const service = new BalanceService(prisma, settingsService, auditService, realtimeStub());

    // ADMIN global — `neighborhoodId` har doim null.
    const auth = mockAuth(RoleName.ADMIN, null);

    const result = await service.adjustBalance(auth, 'b1', {
      amount: '10000',
      type: 'ADMIN_ADJUSTMENT',
      direction: 'CREDIT',
    });

    expect(result.balance.amount).toBe('60000');
  });

  it('prevents adjustments resulting in negative balance', async () => {
    const balanceData = {
      id: 'b1',
      amount: new Prisma.Decimal('5000'),
      currency: 'UZS',
      storeId: 's1',
      courierId: null,
      store: { id: 's1', name: 'Super Store', neighborhoodId: 'n1' },
      courier: null,
    };

    const prisma: any = {
      balance: {
        findUnique: vi.fn().mockResolvedValue(balanceData),
        findUniqueOrThrow: vi.fn().mockResolvedValue(balanceData),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const settingsService: any = {};
    const auditService: any = {};

    const service = new BalanceService(prisma, settingsService, auditService, realtimeStub());
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'n1');

    await expect(
      service.adjustBalance(auth, 'b1', {
        amount: '10000',
        type: 'DEBIT',
        direction: 'DEBIT',
      }),
    ).rejects.toThrowError(
      new AppError({
        statusCode: 409,
        code: ErrorCode.INSUFFICIENT_BALANCE,
        message: 'Balans yetarli emas',
      }),
    );
  });
});
