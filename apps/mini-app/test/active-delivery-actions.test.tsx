import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { OrderStatus } from '@qorgon/types';
import { ActiveDeliveryActions } from '../src/screens/courier/ActiveDeliveryActions';
import type { OrderView } from '../src/screens/shared';

/**
 * Kuryerning faol yetkazish tugmalari — ikki bosqich, `pickedUpAt` ga
 * bog'liq:
 *   - hali olmagan: "Do'kondan oldim" + "Voz kechish"
 *   - olgan:        faqat "Yetkazib berdim"
 */

afterEach(cleanup);

const baseOrder: OrderView = {
  id: 'o1',
  orderCode: '111111',
  status: OrderStatus.IN_PROGRESS,
  storeName: "Test Do'kon",
  totalAmount: '0',
  createdAt: new Date().toISOString(),
};

describe('ActiveDeliveryActions', () => {
  it('do\'kondan OLMAGAN: "Do\'kondan oldim" va "Voz kechish" bor, "Yetkazib berdim" yo\'q', () => {
    render(
      <ActiveDeliveryActions
        order={{ ...baseOrder, pickedUpAt: null }}
        loading={false}
        onPickup={vi.fn()}
        onDeliver={vi.fn()}
        onRelease={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Do'kondan oldim/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Voz kechish/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Yetkazib berdim/ })).toBeNull();
  });

  it('do\'kondan OLGAN: faqat "Yetkazib berdim", voz kechish tugmasi YO\'Q', () => {
    render(
      <ActiveDeliveryActions
        order={{ ...baseOrder, pickedUpAt: new Date().toISOString() }}
        loading={false}
        onPickup={vi.fn()}
        onDeliver={vi.fn()}
        onRelease={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Yetkazib berdim/ })).toBeTruthy();
    // Do'kondan olingandan keyin voz kechib bo'lmaydi — tugma bo'lmasligi kerak.
    expect(screen.queryByRole('button', { name: /Voz kechish/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Do'kondan oldim/ })).toBeNull();
  });
});
