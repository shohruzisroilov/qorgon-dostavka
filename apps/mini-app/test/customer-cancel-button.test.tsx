import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrderStatus } from '@qorgon/types';
import { CustomerDashboard } from '../src/screens/CustomerDashboard';
import type { OrderView } from '../src/screens/shared';

/**
 * Mijozning "Bekor qilish" tugmasi qachon ko'rinadi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Mijozlar "bekor qilish tugmasi yo'q" deb shikoyat qilishdi. Sabab:
 *  tugma "do'kon tasdiqlagunga qadar" ko'rinardi, tasdiqlash esa
 *  DARHOL bo'ladi (summasiz) — ya'ni bexosdan berilgan buyurtmada
 *  tugma bir necha soniyada g'oyib bo'lardi va mijozda hech qanday
 *  yo'l qolmasdi (bu bosqichda do'kon telefoni ham ko'rinmaydi).
 *
 *  To'g'ri chegara — do'kon SUMMANI kiritgan payt. Shu qoida sirg'anib
 *  ketmasligi uchun test aynan tugmaning ko'rinishini tekshiradi.
 * ══════════════════════════════════════════════════════════════════════
 */

afterEach(cleanup);

const baseOrder: OrderView = {
  id: 'o1',
  orderCode: '111111',
  status: OrderStatus.WAITING_FOR_STORE,
  storeName: "Test Do'kon",
  totalAmount: '0',
  subtotalAmount: '0',
  createdAt: new Date().toISOString(),
};

function renderDashboard(order: OrderView, onCancelOrder = vi.fn()) {
  render(
    <CustomerDashboard
      firstName="Shohruz"
      orders={[order]}
      stores={[]}
      loading={false}
      error={null}
      realtimeStatus="connected"
      actionLoading={false}
      onRetry={() => {}}
      onStartOrder={() => {}}
      onOpenOrder={() => {}}
      onCancelOrder={onCancelOrder}
    />,
  );

  return onCancelOrder;
}

const cancelButton = () => screen.queryByRole('button', { name: 'Bekor qilish' });

describe('mijoz — "Bekor qilish" tugmasi', () => {
  it("do'kon javob kutayotganda ko'rinadi", () => {
    renderDashboard(baseOrder);
    expect(cancelButton()).not.toBeNull();
  });

  it("do'kon qabul qilgan, lekin summa kiritmagan bo'lsa — HALI ko'rinadi", () => {
    renderDashboard({ ...baseOrder, status: OrderStatus.STORE_ACCEPTED, subtotalAmount: '0' });
    expect(cancelButton()).not.toBeNull();
  });

  it('summa kiritilgandan keyin yo\'qoladi va sabab tushuntiriladi', () => {
    renderDashboard({
      ...baseOrder,
      status: OrderStatus.COURIER_SEARCHING,
      subtotalAmount: '60000',
      totalAmount: '65000',
    });

    expect(cancelButton()).toBeNull();
    expect(screen.getByText(/summasini kiritdi/)).toBeTruthy();
  });

  /**
   * Kuryer topilmasa buyurtma STORE_ACCEPTED ga QAYTADI — lekin summa
   * allaqachon kiritilgan. Faqat statusga qarasak, tugma shu yerda
   * noto'g'ri qayta paydo bo'lardi.
   */
  it("kuryer topilmay STORE_ACCEPTED ga qaytganda qayta paydo bo'lmaydi", () => {
    renderDashboard({
      ...baseOrder,
      status: OrderStatus.STORE_ACCEPTED,
      subtotalAmount: '75000',
    });

    expect(cancelButton()).toBeNull();
  });

  it('sabab tanlab tasdiqlanganda buyurtma ID va sabab bilan chaqiriladi', async () => {
    const user = userEvent.setup();
    const onCancelOrder = renderDashboard(baseOrder);

    await user.click(screen.getByRole('button', { name: 'Bekor qilish' }));
    await user.click(screen.getByRole('button', { name: 'Xato buyurtma berdim' }));
    // Panel ichidagi tasdiqlash tugmasi — endi ikkita "Bekor qilish" bor.
    const confirm = screen.getAllByRole('button', { name: 'Bekor qilish' }).at(-1)!;
    await user.click(confirm);

    expect(onCancelOrder).toHaveBeenCalledWith('o1', 'Xato buyurtma berdim');
  });
});
