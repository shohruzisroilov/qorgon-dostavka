import { describe, it, expect, vi } from 'vitest';
import { OrderStatus, RoleName, UserRoleStatus } from '@qorgon/types';
import { OrderService } from '../src/modules/orders/order.service';

/**
 * Buyurtma hodisalarida Telegram push bildirishnomasi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Mini App'dagi ovoz Web Audio API bilan ishlaydi — u faqat ilova
 *  OCHIQ bo'lganda ishlaydi. Do'konchi yoki kuryer Telegram'ni yopib
 *  qo'ysa, WebSocket uziladi va hech qanday ovoz chiqmaydi. Shuning
 *  uchun yangi buyurtma va yangi taklif alohida Telegram xabari
 *  orqali ham yuboriladi — bu Telegram'ning o'z push+ovoz tizimidan
 *  foydalanadi va ilova yopiq bo'lsa ham yetib boradi.
 *
 *  `telegramBot` konstruktorda IXTIYORIY — testlarning aksari uni
 *  bermaydi. Shu holatda push jimgina o'tkazib yuborilishi (xato
 *  tashlamasligi) ham shu yerda mahkamlangan, aks holda mavjud
 *  testlarning barchasi buzilardi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * DIQQAT: soxta bot AYNAN `pushNotify` chaqiradigan metodni taqlid
 * qilishi shart. Ilgari bu yerda `sendMessage` edi va servis
 * `sendOrderAudioAlert` ga o'tganda testlar jimgina noto'g'ri holatga
 * tushdi: bir qismi yiqildi, "chaqirilmadi" deb tekshiradiganlari esa
 * O'TAVERDI — chunki `sendMessage` haqiqatan hech qachon
 * chaqirilmasdi. Shu sababli nom bitta joyda, `mockTelegramBot` da.
 */

function mockAuth(role: RoleName, storeId: string | null = null): any {
  return {
    userId: 'test-user-id',
    roles: [{ role, status: UserRoleStatus.ACTIVE, storeId, courierId: null }],
    activeRole: { role, neighborhoodId: 'neighborhood-1', storeId, courierId: null },
    permissions: new Set(['order:assign_courier']),
  };
}

const noopRealtime: any = {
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

/**
 * Soxta bot — `pushNotify` ishlatadigan yagona metod bilan.
 *
 * `pushNotify` uni `(chatId, text, buttonText?)` bilan chaqiradi.
 * Argumentlar `toHaveBeenCalledWith` bilan emas, yozib olingan
 * chaqiruvdan o'qib tekshiriladi: aks holda kelajakda ixtiyoriy
 * to'rtinchi argument qo'shilsa, mazmunan to'g'ri testlar yiqilardi.
 */
function mockTelegramBot(behaviour?: { fails?: boolean }): any {
  return {
    sendOrderAudioAlert: behaviour?.fails
      ? vi.fn().mockRejectedValue(new Error('network'))
      : vi.fn().mockResolvedValue(true),
  };
}

/** Yozib olingan chaqiruvdan chat id va matnni oladi. */
function firstAlert(bot: any): { chatId: number; text: string } {
  const call = bot.sendOrderAudioAlert.mock.calls[0];
  if (!call) throw new Error('sendOrderAudioAlert umuman chaqirilmadi');
  return { chatId: call[0], text: call[1] };
}

function buildAssignCourierService(telegramBot?: any) {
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
    subtotalAmount: { toString: () => '0' },
    deliveryFee: { toString: () => '0' },
    totalAmount: { toString: () => '0' },
    deliveryAddress: null,
    customerNote: null,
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
    orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    userRole: {
      findFirst: vi.fn().mockResolvedValue({ user: { telegramId: 555n } }),
    },
    $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
  };

  const service = new OrderService(
    prisma,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    noopRealtime,
    telegramBot,
  );

  const auth = mockAuth(RoleName.STORE_OWNER, storeId);
  const assertCourierAssignable = vi.fn().mockResolvedValue({ id: courierId, fullName: 'Test Courier' });

  return { service, prisma, auth, orderId, courierId, assertCourierAssignable };
}

function buildRejectByStoreService(telegramBot?: any) {
  const orderId = 'order-1';
  const storeId = 'store-1';
  const customerId = 'customer-1';

  const orderData = {
    id: orderId,
    storeId,
    status: OrderStatus.WAITING_FOR_STORE,
  };
  const updatedOrderData = {
    ...orderData,
    status: OrderStatus.CANCELLED,
    customerId,
    orderCode: '654321',
    courierId: null,
    subtotalAmount: { toString: () => '0' },
    deliveryFee: { toString: () => '0' },
    totalAmount: { toString: () => '0' },
    deliveryAddress: null,
    customerNote: null,
    createdAt: new Date(),
    expiresAt: null,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: new Date(),
    store: { name: 'Test Store', phoneNumber: '1234' },
    courier: null,
    customer: { id: customerId, firstName: 'John', lastName: 'Doe', phoneNumber: '9999' },
  };

  const prisma: any = {
    order: {
      findUnique: vi.fn().mockResolvedValue(orderData),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue(updatedOrderData),
    },
    orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
    user: {
      findUnique: vi.fn().mockResolvedValue({ telegramId: 999n }),
    },
    $transaction: vi.fn().mockImplementation((cb) => cb(prisma)),
  };

  const service = new OrderService(
    prisma,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    noopRealtime,
    telegramBot,
  );

  const auth = mockAuth(RoleName.STORE_OWNER, storeId);

  return { service, prisma, auth, orderId, customerId };
}

describe('OrderService — Telegram push bildirishnomasi', () => {
  it('do\'kon rad etganda mijozga SABAB bilan push yuboriladi', async () => {
    const telegramBot = mockTelegramBot();
    const { service, prisma, auth, orderId, customerId } = buildRejectByStoreService(telegramBot);

    await service.rejectByStore(auth, orderId, 'Mahsulot tugagan');
    await new Promise((resolve) => setImmediate(resolve));

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: customerId },
      select: { telegramId: true, expoPushToken: true },
    });

    const { chatId, text } = firstAlert(telegramBot);
    expect(chatId).toBe(999);
    expect(text).toContain('Mahsulot tugagan');
  });


  it('kuryer biriktirilganda uning telegramId siga xabar yuboriladi', async () => {
    const telegramBot = mockTelegramBot();
    const { service, prisma, auth, orderId, courierId, assertCourierAssignable } =
      buildAssignCourierService(telegramBot);

    await service.assignCourier(auth, orderId, courierId, assertCourierAssignable);
    // pushNotify `void` bilan chaqiriladi — mikrotasklarning
    // tugashini kutamiz.
    await new Promise((resolve) => setImmediate(resolve));

    expect(prisma.userRole.findFirst).toHaveBeenCalledWith({
      where: { courierId },
      select: { user: { select: { telegramId: true, expoPushToken: true } } },
    });

    const { chatId, text } = firstAlert(telegramBot);
    expect(chatId).toBe(555);
    expect(text).toContain('Test Store');
  });

  it('telegramBot berilmagan bo\'lsa (testlardagi odatiy holat) xato tashlamaydi', async () => {
    const { service, prisma, auth, orderId, courierId, assertCourierAssignable } =
      buildAssignCourierService(undefined);

    await expect(
      service.assignCourier(auth, orderId, courierId, assertCourierAssignable),
    ).resolves.toBeDefined();
    await new Promise((resolve) => setImmediate(resolve));

    // So'rov BARIBIR ketadi: Telegram yagona yo'l emas — mobil ilova
    // uchun Expo push tokeni ham shu qatordan olinadi. Muhimi, Telegram
    // yo'qligi buyurtma oqimini to'xtatmasligi.
    expect(prisma.userRole.findFirst).toHaveBeenCalledWith({
      where: { courierId },
      select: { user: { select: { telegramId: true, expoPushToken: true } } },
    });
  });

  it('foydalanuvchida telegramId bo\'lmasa jimgina o\'tkazib yuboradi', async () => {
    const telegramBot = mockTelegramBot();
    const { service, prisma, auth, orderId, courierId, assertCourierAssignable } =
      buildAssignCourierService(telegramBot);
    prisma.userRole.findFirst.mockResolvedValue({ user: { telegramId: null } });

    await service.assignCourier(auth, orderId, courierId, assertCourierAssignable);
    await new Promise((resolve) => setImmediate(resolve));

    expect(telegramBot.sendOrderAudioAlert).not.toHaveBeenCalled();
  });

  it('Telegram API xato bersa ham buyurtma oqimi buzilmaydi', async () => {
    const telegramBot = mockTelegramBot({ fails: true });
    const { service, auth, orderId, courierId, assertCourierAssignable } =
      buildAssignCourierService(telegramBot);

    await expect(
      service.assignCourier(auth, orderId, courierId, assertCourierAssignable),
    ).resolves.toBeDefined();
  });
});
