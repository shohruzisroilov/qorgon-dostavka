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
        // Boshqa faol buyurtma yo'q — bir vaqtda bitta cheklovi o'tadi.
        count: vi.fn().mockResolvedValue(0),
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
    // Cheklov tekshiruvi qabul qilinayotgan buyurtmaning O'ZINI sanoqqa
    // qo'shmasligi shart (`id: { not }`) — aks holda hech qachon
    // qabul qila olmasdi.
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: {
        courierId,
        status: expect.anything(),
        id: { not: orderId },
      },
    });
    expect(result.status).toBe(OrderStatus.IN_PROGRESS);
    expect(realtime.courierAccepted).toHaveBeenCalledWith(
      expect.objectContaining({ storeId: 'store-1', status: OrderStatus.IN_PROGRESS }),
    );
  });

  it('acceptCourierAssignment kuryerda boshqa faol buyurtma bo\'lsa rad etadi (409)', async () => {
    const orderId = 'order-2';
    const courierId = 'courier-1';

    const orderData = {
      id: orderId,
      courierId: null,
      status: OrderStatus.COURIER_SEARCHING,
      storeId: 'store-1',
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(orderData),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn(),
        // Kuryerda allaqachon bitta faol buyurtma bor.
        count: vi.fn().mockResolvedValue(1),
      },
      orderStatusHistory: {
        create: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const realtime: any = {
      courierAccepted: vi.fn(),
      statusChanged: vi.fn(),
    };

    const service = new OrderService(
      prisma,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      realtime,
    );
    const auth = mockAuth(RoleName.COURIER, courierId);

    await expect(service.acceptCourierAssignment(auth, orderId)).rejects.toMatchObject({
      statusCode: 409,
    });

    // O'tish bo'lmasligi kerak — status o'zgarmaydi, event chiqmaydi.
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
    expect(realtime.courierAccepted).not.toHaveBeenCalled();
  });

  it('pickUpOrder sets pickedUpAt without changing status', async () => {
    const orderId = 'order-1';
    const courierId = 'courier-1';

    const orderData = { id: orderId, courierId, status: OrderStatus.IN_PROGRESS };

    const pickedUpOrder = {
      id: orderId,
      courierId,
      status: OrderStatus.IN_PROGRESS,
      storeId: 'store-1',
      neighborhoodId: 'nbhd-1',
      customerId: 'cust-1',
      orderCode: '123456',
      subtotalAmount: { toString: () => '45000' },
      deliveryFee: { toString: () => '5000' },
      totalAmount: { toString: () => '50000' },
      deliveryAddress: 'Test',
      customerNote: '',
      createdAt: new Date(),
      expiresAt: null,
      confirmedAt: null,
      pickedUpAt: new Date(),
      completedAt: null,
      cancelledAt: null,
      courierSearchFailedAt: null,
      store: { id: 'store-1', name: 'Store', phoneNumber: '1' },
      courier: { id: courierId, fullName: 'C', phoneNumber: '2' },
      customer: { id: 'cust-1', firstName: 'J', lastName: 'D', phoneNumber: '9' },
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(orderData),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue(pickedUpOrder),
      },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const realtime: any = { statusChanged: vi.fn(), courierRejected: vi.fn() };
    const service = new OrderService(prisma, {} as any, {} as any, {} as any, {} as any, realtime);
    const auth = mockAuth(RoleName.COURIER, courierId);

    const result = await service.pickUpOrder(auth, orderId);

    // `pickedUpAt: null` sharti CAS uchun — ikki marta bosilsa ikkinchisi o'tmasin.
    expect(prisma.order.updateMany).toHaveBeenCalledWith({
      where: { id: orderId, courierId, status: OrderStatus.IN_PROGRESS, pickedUpAt: null },
      data: { pickedUpAt: expect.any(Date) },
    });
    // Status o'zgarmaydi — faqat pickedUpAt to'ladi.
    expect(result.status).toBe(OrderStatus.IN_PROGRESS);
    expect(result.pickedUpAt).not.toBeNull();
  });

  it('releaseOrder buyurtmani bekor QILMAYDI — hovuzga (COURIER_SEARCHING) qaytaradi', async () => {
    const orderId = 'order-1';
    const courierId = 'courier-1';

    const baseOrder = {
      id: orderId,
      courierId,
      status: OrderStatus.IN_PROGRESS,
      storeId: 'store-1',
      neighborhoodId: 'nbhd-1',
      customerId: 'cust-1',
      pickedUpAt: null,
      orderCode: '123456',
      subtotalAmount: { toString: () => '45000' },
      deliveryFee: { toString: () => '5000' },
      totalAmount: { toString: () => '50000' },
      deliveryAddress: 'Test',
      customerNote: '',
      createdAt: new Date(),
      expiresAt: null,
      confirmedAt: null,
      completedAt: null,
      cancelledAt: null,
      courierSearchFailedAt: null,
      store: { id: 'store-1', name: 'Store', phoneNumber: '1' },
      courier: { id: courierId, fullName: 'C', phoneNumber: '2' },
      customer: { id: 'cust-1', firstName: 'J', lastName: 'D', phoneNumber: '9' },
    };
    const releasedOrder = {
      ...baseOrder,
      status: OrderStatus.COURIER_SEARCHING,
      courierId: null,
      courier: null,
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(baseOrder),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue(releasedOrder),
      },
      courier: { findMany: vi.fn().mockResolvedValue([]) },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
    };

    const settingsService: any = { getInt: vi.fn().mockResolvedValue(15) };
    const realtime: any = { statusChanged: vi.fn(), courierRejected: vi.fn() };
    const service = new OrderService(prisma, {} as any, {} as any, settingsService, {} as any, realtime);
    const auth = mockAuth(RoleName.COURIER, courierId);

    const result = await service.releaseOrder(auth, orderId, 'Transport buzildi');

    // Bekor EMAS — hovuzga qaytadi va kuryer bo'shatiladi.
    expect(result.status).toBe(OrderStatus.COURIER_SEARCHING);
    expect(prisma.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: OrderStatus.COURIER_SEARCHING, courierId: null }),
      }),
    );
    expect(realtime.courierRejected).toHaveBeenCalled();
  });

  it('releaseOrder do\'kondan OLINGAN buyurtmada rad etadi (409) — bekor qilib bo\'lmaydi', async () => {
    const orderId = 'order-1';
    const courierId = 'courier-1';

    const orderData = {
      id: orderId,
      courierId,
      status: OrderStatus.IN_PROGRESS,
      storeId: 'store-1',
      neighborhoodId: 'nbhd-1',
      pickedUpAt: new Date(), // allaqachon do'kondan olingan
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(orderData),
        updateMany: vi.fn(),
      },
      $transaction: vi.fn(),
    };

    const realtime: any = { statusChanged: vi.fn(), courierRejected: vi.fn() };
    const service = new OrderService(prisma, {} as any, {} as any, {} as any, {} as any, realtime);
    const auth = mockAuth(RoleName.COURIER, courierId);

    await expect(service.releaseOrder(auth, orderId, 'sabab')).rejects.toMatchObject({
      statusCode: 409,
    });
    // Hech narsa o'zgarmaydi.
    expect(prisma.order.updateMany).not.toHaveBeenCalled();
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
