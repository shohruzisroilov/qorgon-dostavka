import { describe, it, expect, vi } from 'vitest';
import { OrderStatus, RoleName, UserRoleStatus } from '@qorgon/types';
import { Prisma } from '@qorgon/database';
import { OrderService } from '../src/modules/orders/order.service';
import { AppError, ErrorCode } from '../src/shared/errors/app-error';

function mockAuth(role: RoleName, storeId: string | null = null): any {
  return {
    userId: 'test-user-id',
    telegramId: 123456789n,
    roles: [
      {
        userRoleId: 'role-1',
        role,
        status: UserRoleStatus.ACTIVE,
        neighborhoodId: 'neighborhood-1',
        storeId,
        courierId: null,
      },
    ],
    activeRole: {
      userRoleId: 'role-1',
      role,
      neighborhoodId: 'neighborhood-1',
      storeId,
      courierId: null,
    },
    permissions: new Set(['order:create', 'order:assign_courier']),
  };
}

describe('OrderService — Store Owner features', () => {
  it('order creation fails if store balance is insufficient', async () => {
    const prisma: any = {
      order: {
        count: vi.fn().mockResolvedValue(0),
      },
    };
    const userService: any = {
      requireCustomerNeighborhood: vi.fn().mockReturnValue('neighborhood-1'),
    };
    const storeService: any = {
      assertOrderable: vi.fn().mockResolvedValue({ id: 'store-1', name: 'Test Store' }),
    };
    const settingsService: any = {
      getInt: vi.fn().mockResolvedValue(10),
    };
    const balanceService: any = {
      isSufficient: vi.fn().mockResolvedValue({
        sufficient: false,
        amount: '5000',
        threshold: '10000',
      }),
    };

    const realtime: any = {
      orderCreated: vi.fn(),
      storeAccepted: vi.fn(),
      storeRejected: vi.fn(),
      courierAssigned: vi.fn(),
      courierAccepted: vi.fn(),
      courierRejected: vi.fn(),
      statusChanged: vi.fn(),
      timerTick: vi.fn(),
      timerExpired: vi.fn(),
      balanceChanged: vi.fn(),
    };

    const service = new OrderService(
      prisma,
      userService,
      storeService,
      settingsService,
      balanceService,
      realtime,
    );
    const auth = mockAuth(RoleName.CUSTOMER);

    await expect(
      service.create(auth, {
        storeId: 'store-1',
        deliveryAddress: 'Test Address',
        customerNote: '2 kg apples',
      }),
    ).rejects.toThrowError("Do'kon balansi yetarli bo'lmaganligi sababli yangi buyurtma qabul qila olmaydi");

    expect(storeService.assertOrderable).toHaveBeenCalledWith('neighborhood-1', 'store-1');
    expect(balanceService.isSufficient).toHaveBeenCalledWith({ storeId: 'store-1' });
  });

  it('assignCourier successfully transitions order to COURIER_ASSIGNED', async () => {
    const orderId = 'order-1';
    const courierId = 'courier-1';
    const storeId = 'store-1';

    const orderData = {
      id: orderId,
      storeId,
      status: OrderStatus.STORE_ACCEPTED,
      neighborhoodId: 'neighborhood-1',
    };

    const updatedOrderData = {
      ...orderData,
      status: OrderStatus.COURIER_ASSIGNED,
      courierId,
      orderCode: '123456',
      subtotalAmount: { toString: () => '45000' },
      deliveryFee: { toString: () => '5000' },
      totalAmount: { toString: () => '50000' },
      deliveryAddress: 'Test Address',
      customerNote: '2 kg apples',
      createdAt: new Date(),
      expiresAt: null,
      confirmedAt: null,
      completedAt: null,
      cancelledAt: null,
      store: { name: 'Test Store', phoneNumber: '1234' },
      courier: { id: courierId, fullName: 'Test Courier', phoneNumber: '5678' },
      customer: { firstName: 'John', lastName: 'Doe', phoneNumber: '9999' },
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(orderData),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue(updatedOrderData),
      },
      orderStatusHistory: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const userService: any = {};
    const storeService: any = {};
    const settingsService: any = {};
    const balanceService: any = {};

    const realtime: any = {
      orderCreated: vi.fn(),
      storeAccepted: vi.fn(),
      storeRejected: vi.fn(),
      courierAssigned: vi.fn(),
      courierAccepted: vi.fn(),
      courierRejected: vi.fn(),
      statusChanged: vi.fn(),
      timerTick: vi.fn(),
      timerExpired: vi.fn(),
      balanceChanged: vi.fn(),
    };

    const service = new OrderService(
      prisma,
      userService,
      storeService,
      settingsService,
      balanceService,
      realtime,
    );
    const auth = mockAuth(RoleName.STORE_OWNER, storeId);

    const assertCourierAssignable = vi.fn().mockResolvedValue({
      id: courierId,
      fullName: 'Test Courier',
    });

    const result = await service.assignCourier(auth, orderId, courierId, assertCourierAssignable);

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: orderId },
      select: { id: true, storeId: true, status: true, neighborhoodId: true },
    });
    expect(assertCourierAssignable).toHaveBeenCalledWith({
      courierId,
      neighborhoodId: 'neighborhood-1',
    });
    expect(result.status).toBe(OrderStatus.COURIER_ASSIGNED);
    expect(result.courierId).toBe(courierId);
  });

  it('updateSubtotalByStore successfully updates subtotal and total amount before pickup', async () => {
    const orderId = 'order-1';
    const storeId = 'store-1';

    const existingOrder = {
      id: orderId,
      storeId,
      status: OrderStatus.COURIER_SEARCHING,
      neighborhoodId: 'neighborhood-1',
      subtotalAmount: new Prisma.Decimal('500000'),
      deliveryFee: new Prisma.Decimal('5000'),
      pickedUpAt: null,
      courierId: null,
    };

    const updatedOrder = {
      ...existingOrder,
      subtotalAmount: { toString: () => '50000' },
      totalAmount: { toString: () => '55000' },
      orderCode: '123456',
      deliveryAddress: 'Test Address',
      customerNote: null,
      createdAt: new Date(),
      expiresAt: null,
      confirmedAt: null,
      completedAt: null,
      cancelledAt: null,
      store: { name: 'Test Store', phoneNumber: '1234' },
      courier: null,
      customer: { firstName: 'John', lastName: 'Doe', phoneNumber: '9999' },
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(existingOrder),
        update: vi.fn().mockResolvedValue({}),
        findUniqueOrThrow: vi.fn().mockResolvedValue(updatedOrder),
      },
      orderStatusHistory: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const settingsService: any = {
      getInt: vi.fn().mockResolvedValue(1000000),
    };

    const realtime: any = {
      statusChanged: vi.fn(),
    };

    const service = new OrderService(
      prisma,
      {} as any,
      {} as any,
      settingsService,
      {} as any,
      realtime,
    );
    const auth = mockAuth(RoleName.STORE_OWNER, storeId);

    const result = await service.updateSubtotalByStore(auth, orderId, '50000');

    expect(prisma.order.update).toHaveBeenCalledWith({
      where: { id: orderId },
      data: expect.objectContaining({
        subtotalAmount: expect.anything(),
        totalAmount: expect.anything(),
      }),
    });
    expect(realtime.statusChanged).toHaveBeenCalled();
    expect(result.subtotalAmount).toBe('50000');
  });

  it('updateSubtotalByStore fails if order is already picked up', async () => {
    const orderId = 'order-1';
    const storeId = 'store-1';

    const existingOrder = {
      id: orderId,
      storeId,
      status: OrderStatus.IN_PROGRESS,
      neighborhoodId: 'neighborhood-1',
      subtotalAmount: { toString: () => '50000' },
      deliveryFee: { toString: () => '5000' },
      pickedUpAt: new Date(),
      courierId: 'courier-1',
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(existingOrder),
      },
    };

    const service = new OrderService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const auth = mockAuth(RoleName.STORE_OWNER, storeId);

    await expect(service.updateSubtotalByStore(auth, orderId, '60000')).rejects.toThrowError(
      'Kuryer mahsulotni olib bo\'lgan — endi summani o\'zgartirib bo\'lmaydi',
    );
  });

  it('rejectByStore fails if store has already set the subtotal amount', async () => {
    const orderId = 'order-1';
    const storeId = 'store-1';

    const existingOrder = {
      id: orderId,
      storeId,
      status: OrderStatus.STORE_ACCEPTED,
      subtotalAmount: new Prisma.Decimal('50000'),
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(existingOrder),
      },
    };

    const service = new OrderService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const auth = mockAuth(RoleName.STORE_OWNER, storeId);

    await expect(service.rejectByStore(auth, orderId, 'Xato buyurtma')).rejects.toThrowError(
      'Mahsulot summasi kiritilgandan so\'ng do\'konchi buyurtmani bekor qila olmaydi',
    );
  });
});
