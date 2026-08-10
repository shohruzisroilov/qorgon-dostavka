import { describe, it, expect, vi } from 'vitest';
import { OrderStatus, RoleName, UserRoleStatus } from '@qorgon/types';
import { OrderService } from '../src/modules/orders/order.service';
import { AppError } from '../src/shared/errors/app-error';

function mockAuth(role: RoleName, userId = 'user-1'): any {
  return {
    userId,
    telegramId: 123456789n,
    roles: [
      {
        userRoleId: 'role-1',
        role,
        status: UserRoleStatus.ACTIVE,
        neighborhoodId: 'neighborhood-1',
        storeId: null,
        courierId: null,
      },
    ],
    activeRole: {
      userRoleId: 'role-1',
      role,
      neighborhoodId: 'neighborhood-1',
      storeId: null,
      courierId: null,
    },
    permissions: new Set(['order:create']),
  };
}

describe('OrderService — Order Reviews', () => {
  it('successfully creates review for a completed order', async () => {
    const orderId = 'order-1';
    const customerId = 'user-1';

    const completedOrder = {
      id: orderId,
      customerId,
      storeId: 'store-1',
      courierId: 'courier-1',
      status: OrderStatus.COMPLETED,
    };

    const reviewData = {
      rating: 5,
      comment: 'Ajoyib hızmat va platforma!',
      createdAt: new Date(),
    };

    const orderWithReview = {
      ...completedOrder,
      orderCode: '123456',
      subtotalAmount: { toString: () => '50000' },
      deliveryFee: { toString: () => '5000' },
      totalAmount: { toString: () => '55000' },
      deliveryAddress: 'Test Address',
      customerNote: null,
      createdAt: new Date(),
      expiresAt: null,
      confirmedAt: null,
      pickedUpAt: new Date(),
      completedAt: new Date(),
      cancelledAt: null,
      courierSearchFailedAt: null,
      store: { name: 'Test Store', phoneNumber: '1234' },
      courier: { id: 'courier-1', fullName: 'Test Courier', phoneNumber: '5678' },
      customer: { firstName: 'John', lastName: 'Doe', phoneNumber: '9999' },
      review: reviewData,
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(completedOrder),
        findUniqueOrThrow: vi.fn().mockResolvedValue(orderWithReview),
      },
      orderReview: {
        upsert: vi.fn().mockResolvedValue(reviewData),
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
    const auth = mockAuth(RoleName.CUSTOMER, customerId);

    const result = await service.createOrderReview(auth, orderId, {
      rating: 5,
      comment: 'Ajoyib hızmat va platforma!',
    });

    expect(prisma.orderReview.upsert).toHaveBeenCalledWith({
      where: { orderId },
      create: {
        orderId,
        customerId,
        storeId: 'store-1',
        courierId: 'courier-1',
        rating: 5,
        comment: 'Ajoyib hızmat va platforma!',
      },
      update: {
        rating: 5,
        comment: 'Ajoyib hızmat va platforma!',
      },
    });

    expect(result.review).toBeDefined();
    expect(result.review?.rating).toBe(5);
    expect(result.review?.comment).toBe('Ajoyib hızmat va platforma!');
  });

  it('fails if order is not completed', async () => {
    const orderId = 'order-1';
    const customerId = 'user-1';

    const activeOrder = {
      id: orderId,
      customerId,
      storeId: 'store-1',
      courierId: 'courier-1',
      status: OrderStatus.IN_PROGRESS,
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(activeOrder),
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
    const auth = mockAuth(RoleName.CUSTOMER, customerId);

    await expect(
      service.createOrderReview(auth, orderId, { rating: 5 }),
    ).rejects.toThrowError('Faqat yetkazib berilgan (yakunlangan) buyurtmalarni baholash mumkin');
  });

  it('fails if order belongs to another customer', async () => {
    const orderId = 'order-1';
    const customerId = 'user-other';

    const completedOrder = {
      id: orderId,
      customerId,
      storeId: 'store-1',
      courierId: 'courier-1',
      status: OrderStatus.COMPLETED,
    };

    const prisma: any = {
      order: {
        findUnique: vi.fn().mockResolvedValue(completedOrder),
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
    const auth = mockAuth(RoleName.CUSTOMER, 'user-my-id');

    await expect(
      service.createOrderReview(auth, orderId, { rating: 4 }),
    ).rejects.toThrowError('Buyurtma topilmadi');
  });
});
