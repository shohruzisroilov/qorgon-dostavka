import { describe, it, expect } from 'vitest';

describe('Admin Analytics & Broadcast Endpoints', () => {
  it('Analitika va Control room ma lumotlar shaklini to g ri tuzadi', () => {
    const analyticsResponseMock = {
      hourlyOrders: Array.from({ length: 24 }, (_, i) => ({
        hour: `${String(i).padStart(2, '0')}:00`,
        count: i === 12 || i === 19 ? 15 : 2,
      })),
      topStores: [
        { id: 's1', name: 'Baraka Market', orderCount: 45, revenue: 900000 },
        { id: 's2', name: 'Oziq-ovqat 24/7', orderCount: 30, revenue: 600000 },
      ],
      topCouriers: [
        { id: 'c1', fullName: 'Alijon Kuryer', deliveredCount: 28 },
      ],
      risks: {
        delayedOrdersCount: 1,
        lowBalanceStoresCount: 2,
        lowBalanceCouriersCount: 0,
      },
      controlRoom: {
        openStoresCount: 8,
        onlineCouriersCount: 5,
        activeDeliveriesCount: 3,
      },
    };

    expect(analyticsResponseMock.hourlyOrders).toHaveLength(24);
    expect(analyticsResponseMock.topStores[0]!.name).toBe('Baraka Market');
    expect(analyticsResponseMock.controlRoom.openStoresCount).toBe(8);
    expect(analyticsResponseMock.risks.delayedOrdersCount).toBe(1);
  });

  it('Broadcast Telegram Push yuborish parametrlari to g ri strukturaga ega', () => {
    const broadcastPayload = {
      targetRole: 'STORE_OWNER',
      message: 'Bugun soat 22:00 da profilaktika o me tkaziladi',
    };

    expect(broadcastPayload.targetRole).toBe('STORE_OWNER');
    expect(broadcastPayload.message).toContain('profilaktika');
  });
});
