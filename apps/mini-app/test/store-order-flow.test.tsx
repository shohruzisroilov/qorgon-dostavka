import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrderStatus } from '@qorgon/types';

vi.mock('../src/telegram/telegram', () => ({
  haptic: { tap: () => {}, success: () => {}, error: () => {}, warning: () => {} },
  confirmAction: vi.fn(async () => true),
}));

import { StoreDashboard, type StoreDashboardProps } from '../src/screens/store/StoreDashboard';

/**
 * Do'konchining buyurtma qabul qilish oqimi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Oqim ataylab soddalashtirildi: qishloq foydalanuvchisi narx yoki
 *  yetkazish haqini kiritmaydi — hammasi telefonda kelishiladi. Ilgari
 *  "Qabul qilish" `PricingSheet` ni ochardi va u olib tashlandi.
 *
 *  Bu test ikkita jimgina buziladigan narsani mahkamlaydi:
 *    1. Qabul qilish HECH QANDAY oraliq forma ochmaydi va darhol
 *       0/0 summa bilan yuboriladi. Kimdir narx formasini qaytarsa,
 *       test yiqiladi.
 *    2. Qabul qilingandan keyin mijozning ismi va telefoni EKRANDA
 *       bo'ladi — butun oqim shu qo'ng'iroqqa tayanadi, shuning uchun
 *       telefon yo'qolsa oqim ishlamay qoladi.
 * ══════════════════════════════════════════════════════════════════════
 */

afterEach(cleanup);

const baseOrder = {
  orderCode: 1001,
  storeName: "Test Do'kon",
  totalAmount: '0.00',
  expiresAt: null,
  deliveryAddress: null,
  customerNote: null,
};

function setup(overrides: Partial<StoreDashboardProps> = {}) {
  const props: StoreDashboardProps = {
    store: { name: "Test Do'kon", isOpen: true },
    balance: { amount: '100000', minThreshold: '10000', isSufficient: true },
    orders: [],
    couriers: [],
    loading: false,
    error: null,
    actionLoading: false,
    realtimeStatus: 'connected' as never,
    onRetry: vi.fn(),
    onToggleShift: vi.fn(),
    onConfirmOrder: vi.fn(),
    onRejectOrder: vi.fn(),
    onAssignCourier: vi.fn(),
    onOpenOrder: vi.fn(),
    onOpenBalance: vi.fn(),
    ...overrides,
  };
  render(<StoreDashboard {...props} />);
  return props;
}

describe('StoreDashboard — soddalashtirilgan qabul qilish', () => {
  it('narx so\'ramasdan, bitta bosishda 0/0 bilan tasdiqlaydi', async () => {
    const user = userEvent.setup();
    const props = setup({
      orders: [
        { ...baseOrder, id: 'o1', status: OrderStatus.WAITING_FOR_STORE },
      ] as never,
    });

    await user.click(screen.getByRole('button', { name: /Qabul qilish/i }));

    // Summa telefonda kelishiladi — UI hech narsa so'ramaydi.
    expect(props.onConfirmOrder).toHaveBeenCalledWith('o1', '0', '0');
  });

  it('qabul qilingan buyurtmada mijoz ismi va telefoni ko\'rinadi', () => {
    setup({
      orders: [
        {
          ...baseOrder,
          id: 'o2',
          status: OrderStatus.STORE_ACCEPTED,
          customerName: 'Alisher',
          customerPhone: '+998901234567',
        },
      ] as never,
    });

    expect(screen.getByText(/Alisher/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+998901234567/ })).toBeTruthy();
  });

  it('kutayotgan buyurtmada mijoz telefoni HALI ko\'rinmaydi', () => {
    setup({
      orders: [
        {
          ...baseOrder,
          id: 'o3',
          status: OrderStatus.WAITING_FOR_STORE,
          customerName: 'Alisher',
          customerPhone: '+998901234567',
        },
      ] as never,
    });

    // Kontakt faqat do'kon buyurtmani olgandan keyin ochiladi.
    expect(screen.queryByText(/\+998901234567/)).toBeNull();
  });
});

/**
 * Jarayondagi buyurtmani bekor qilish.
 *
 * Kuryer topilmasa yoki mijoz telefon qilib voz kechsa, do'konchi
 * buyurtmani sabab bilan to'xtatadi. Sabab MAJBURIY — mijoz aynan
 * shuni ko'radi, sababsiz bekor qilish esa uni telefon qilishga
 * majbur qiladi va butun maqsadni yo'qqa chiqaradi.
 */
describe('StoreDashboard — jarayondagi buyurtmani bekor qilish', () => {
  const activeOrder = {
    ...baseOrder,
    id: 'o9',
    status: OrderStatus.STORE_ACCEPTED,
    customerName: 'Alisher',
    customerPhone: '+998901234567',
  };

  it('sabab bilan bekor qiladi', async () => {
    const user = userEvent.setup();
    const props = setup({ orders: [activeOrder] as never });

    await user.click(screen.getByRole('button', { name: /Bekor qilish/i }));
    await user.click(screen.getByRole('button', { name: /Kuryer topilmadi/i }));
    await user.click(screen.getAllByRole('button', { name: /^Bekor qilish$/i }).at(-1)!);

    expect(props.onRejectOrder).toHaveBeenCalledWith('o9', 'Kuryer topilmadi');
  });

  it('sababsiz bekor qilishga YO\'L QO\'YMAYDI', async () => {
    const user = userEvent.setup();
    const props = setup({ orders: [activeOrder] as never });

    await user.click(screen.getByRole('button', { name: /Bekor qilish/i }));
    await user.click(screen.getAllByRole('button', { name: /^Bekor qilish$/i }).at(-1)!);

    expect(props.onRejectOrder).not.toHaveBeenCalled();
  });
});
