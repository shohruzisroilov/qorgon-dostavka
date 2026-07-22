import { describe, it, expect, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { RoleName, UserRoleStatus, StoreStatus } from '@qorgon/types';
import { StoreService } from '../src/modules/stores/store.service';
import { CourierService } from '../src/modules/couriers/courier.service';
import { AppError } from '../src/shared/errors/app-error';

function mockAuth(role: RoleName, neighborhoodId: string | null = 'neighborhood-1'): any {
  return {
    userId: 'admin-user-id',
    telegramId: 123456789n,
    roles: [
      {
        userRoleId: 'role-1',
        role,
        status: UserRoleStatus.ACTIVE,
        neighborhoodId,
        storeId: null,
        courierId: null,
      },
    ],
    activeRole: {
      userRoleId: 'role-1',
      role,
      neighborhoodId,
      storeId: null,
      courierId: null,
    },
  };
}

describe('StoreService — Admin operations', () => {
  it('SUPER_ADMIN can create store within their neighborhood', async () => {
    const prisma: any = {
      store: {
        create: vi.fn().mockImplementation(({ data }) => ({
          ...data,
          id: 'store-1',
          createdAt: new Date(),
        })),
      },
      balance: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };
    const userService: any = {};
    const service = new StoreService(prisma, userService, {} as any);
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'n1');

    const result = await service.create(auth, {
      name: 'Test Store',
      category: 'Food',
      address: 'Test Addr',
      phoneNumber: '1234',
      neighborhoodId: 'n1',
    });

    expect(prisma.store.create).toHaveBeenCalled();
    expect(prisma.balance.create).toHaveBeenCalled();
    expect(result.name).toBe('Test Store');
  });

  it('SUPER_ADMIN cannot create store in another neighborhood', async () => {
    const prisma: any = {};
    const userService: any = {};
    const service = new StoreService(prisma, userService, {} as any);
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'n1');

    await expect(
      service.create(auth, {
        name: 'Test Store',
        neighborhoodId: 'other-neighborhood',
      }),
    ).rejects.toThrowError(AppError);
  });
});

describe('CourierService — Admin operations', () => {
  it('SUPER_ADMIN can create courier in their neighborhood', async () => {
    const prisma: any = {
      courier: {
        create: vi.fn().mockImplementation(({ data }) => ({
          ...data,
          id: 'courier-1',
          createdAt: new Date(),
        })),
      },
      balance: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };
    const service = new CourierService(prisma);
    const auth = mockAuth(RoleName.SUPER_ADMIN, 'n1');

    const result = await service.create(auth, {
      fullName: 'John Courier',
      vehicleType: 'bicycle',
      phoneNumber: '5678',
      neighborhoodId: 'n1',
    });

    expect(prisma.courier.create).toHaveBeenCalled();
    expect(prisma.balance.create).toHaveBeenCalled();
    expect(result.fullName).toBe('John Courier');
  });
});
