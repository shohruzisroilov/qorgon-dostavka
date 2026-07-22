import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { OrderStatus } from '@qorgon/types';
import { ActiveDeliveryActions } from '../src/screens/courier/ActiveDeliveryActions';
import type { OrderView } from '../src/screens/shared';

/**
 * Kuryerning faol yetkazish tugmalari.
 *
 * "Oldim"/"Yo'ldaman" olib tashlandi — ular buyurtma HOLATINI
 * o'zgartirmasdi, faqat ikkita ortiqcha bosish edi. Faqat holat
 * o'zgartiradigan ikkita tugma qoladi: Yetkazdim / Yetkazolmadim.
 */

afterEach(cleanup);

const order: OrderView = {
  id: 'o1',
  orderCode: '111111',
  status: OrderStatus.IN_PROGRESS,
  storeName: "Test Do'kon",
  totalAmount: '0',
  createdAt: new Date().toISOString(),
};

describe('ActiveDeliveryActions', () => {
  it('faqat Yetkazdim va Yetkazolmadim tugmalari bor', () => {
    render(
      <ActiveDeliveryActions order={order} loading={false} onDeliver={vi.fn()} onFail={vi.fn()} />,
    );

    expect(screen.getByRole('button', { name: 'Yetkazdim' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Yetkazolmadim' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Oldim' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Yo'ldaman/ })).toBeNull();
  });
});
