import { describe, it, expect, vi } from 'vitest';
import { OrderStatus, RoleName, UserRoleStatus } from '@qorgon/types';
import { OrderService } from '../src/modules/orders/order.service';

function mockAuth(role: RoleName, courierId: string | null = null): any {
  return {
    userId: 'test-user-id',
    telegramId: 123456789n,
    roles: [
      {
        userRoleId: 'role-1',
        role,
        status: UserRoleStatus.ACTIVE,
        neighborhoodId: 'neighborhood-1',
        storeId: null,
        courierId,
      },
    ],
    activeRole: {
      userRoleId: 'role-1',
      role,
      neighborhoodId: 'neighborhood-1',
      storeId: null,
      courierId,
    },
    permissions: new Set(['order:read:own', 'order:accept', 'order:update_delivery_status']),
  };
}

describe('OrderService — Courier features', () => {
  it('acceptCourierAssignment successfully transitions order to IN_PROGRESS', async () => {
    const orderId = 'order-1';
    const courierId = 'courier-1';

    const orderData = {
      id: orderId,
      courierId,
      status: OrderStatus.COURIER_ASSIGNED,
      storeId: 'store-1',
    };

    const updatedOrderData = {
      ...orderData,
      status: OrderStatus.IN_PROGRESS,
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
    const auth = mockAuth(RoleName.COURIER, courierId);

    const result = await service.acceptCourierAssignment(auth, orderId);

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: orderId },
      select: { id: true, status: true, courierId: true, storeId: true },
    });
    expect(result.status).toBe(OrderStatus.IN_PROGRESS);
    expect(realtime.courierAccepted).toHaveBeenCalledWith(
      expect.objectContaining({ storeId: 'store-1', status: OrderStatus.IN_PROGRESS }),
    );
  });

  it('deliverOrder runs transaction to transition status and deduct commissions', async () => {
    const orderId = 'order-1';
    const courierId = 'courier-1';
    const storeId = 'store-1';
    const neighborhoodId = 'neighborhood-1';

    const orderData = {
      id: orderId,
      courierId,
      status: OrderStatus.IN_PROGRESS,
      storeId,
      // Komissiya stavkasi shu mahalla sozlamasidan o'qiladi.
      neighborhoodId,
    };

    const updatedOrderData = {
      ...orderData,
      status: OrderStatus.COMPLETED,
      orderCode: '123456',
      subtotalAmount: { toString: () => '45000' },
      deliveryFee: { toString: () => '5000' },
      totalAmount: { toString: () => '50000' },
      deliveryAddress: 'Test Address',
      customerNote: '2 kg apples',
      createdAt: new Date(),
      expiresAt: null,
      confirmedAt: null,
      completedAt: new Date(),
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
      $transaction: vi.fn().mockImplementation(async (cb) => cb(prisma)),
    };

    const userService: any = {};
    const storeService: any = {};
    const settingsService: any = {};
    
    const balanceService: any = {
      deductCommissions: vi.fn().mockResolvedValue([]),
      announceCommissions: vi.fn().mockResolvedValue(undefined),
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
    const auth = mockAuth(RoleName.COURIER, courierId);

    const result = await service.deliverOrder(auth, orderId);

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        courierId: true,
        storeId: true,
        neighborhoodId: true,
      },
    });
    // Mahalla komissiya servisiga UZATILISHI shart — aks holda
    // stavka global standartdan olinib, mahalla tarifi e'tiborsiz
    // qolardi va pul noto'g'ri yechilardi.
    expect(balanceService.deductCommissions).toHaveBeenCalledWith(prisma, {
      orderId,
      storeId,
      courierId,
      neighborhoodId,
    });
    expect(result.status).toBe(OrderStatus.COMPLETED);
    expect(realtime.statusChanged).toHaveBeenCalledWith(
      expect.objectContaining({ order: expect.objectContaining({ storeId }) }),
    );
  });
});
