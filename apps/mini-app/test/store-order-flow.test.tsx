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
 *  Oqim ataylab soddalashtirildi: qishloq foydalanuvchisi qabul qilish
 *  paytida hech qanday summa kiritmaydi. Ilgari "Qabul qilish"
 *  `PricingSheet` ni ochardi, keyin esa 0/0 summa bilan yuborardi —
 *  ikkalasi ham olib tashlandi. Summa endi keyinroq, "Jarayonda"
 *  bo'limida kuryer chaqirishda so'raladi.
 *
 *  Bu test ikkita jimgina buziladigan narsani mahkamlaydi:
 *    1. Qabul qilish HECH QANDAY oraliq forma ochmaydi va faqat
 *       buyurtma id'sini yuboradi. Kimdir narx formasini yoki soxta
 *       0/0 summani qaytarsa, test yiqiladi.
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
  it('narx so\'ramasdan, bitta bosishda faqat id bilan tasdiqlaydi', async () => {
    const user = userEvent.setup();
    const props = setup({
      orders: [
        { ...baseOrder, id: 'o1', status: OrderStatus.WAITING_FOR_STORE },
      ] as never,
    });

    await user.click(screen.getByRole('button', { name: /Qabul qilish/i }));

    // Summa bu bosqichda UMUMAN yuborilmaydi — u keyin, kuryer
    // chaqirishda kiritiladi. Qo'shimcha argument paydo bo'lsa,
    // demak narx yana qabul qilish bosqichiga qaytarilgan.
    expect(props.onConfirmOrder).toHaveBeenCalledWith('o1');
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
    // Telefon endi formatlangan matn bilan tel: havola — "Qo'ng'iroq
    // qilish" degan qo'shimcha yozuv yo'q.
    expect(screen.getByRole('link').getAttribute('href')).toBe('tel:+998901234567');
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

    // Tayyor sabab matni `RejectSheet` dagi `presets` bilan AYNAN mos
    // bo'lishi kerak — u yerda matn o'zgarsa bu test yiqilib, sabab
    // mijozga qanday ko'rinishini qayta ko'rib chiqishga majbur qiladi.
    await user.click(screen.getByRole('button', { name: /Bekor qilish/i }));
    await user.click(screen.getByRole('button', { name: /Kuryer uzoq vaqt topilmadi/i }));
    await user.click(screen.getAllByRole('button', { name: /^Bekor qilish$/i }).at(-1)!);

    expect(props.onRejectOrder).toHaveBeenCalledWith('o9', 'Kuryer uzoq vaqt topilmadi');
  });

  it('sababsiz bekor qilishga YO\'L QO\'YMAYDI', async () => {
    const user = userEvent.setup();
    const props = setup({ orders: [activeOrder] as never });

    await user.click(screen.getByRole('button', { name: /Bekor qilish/i }));
    await user.click(screen.getAllByRole('button', { name: /^Bekor qilish$/i }).at(-1)!);

    expect(props.onRejectOrder).not.toHaveBeenCalled();
  });

  it('summa kiritilgandan so\'ng bekor qilish tugmasi KO\'RINMAYDI', () => {
    setup({
      orders: [
        {
          ...activeOrder,
          subtotalAmount: '50000.00',
        },
      ] as never,
    });

    expect(screen.queryByRole('button', { name: /Bekor qilish/i })).toBeNull();
  });
});

/**
 * Amal xatosi (masalan "Ishni boshlash" balans yetarli emas) va
 * boshlang'ich yuklash xatosi ENDI ALOHIDA ko'rsatiladi.
 *
 * Ilgari ikkalasi BITTA `error` ga tushib, amal xatosida ham butun
 * ekran umumiy "Ma'lumotni yuklab bo'lmadi" ErrorState'ga
 * almashardi — haqiqiy sabab (masalan "balansda pul yo'q")
 * ko'rinmasdi va ekran "buzilgandek" bo'lib qolardi.
 */
describe('StoreDashboard — amal xatosi ekranni buzmaydi', () => {
  it('actionError bo\'lsa — banner ko\'rinadi, ekran ISHLAYVERADI', () => {
    setup({
      error: null,
      actionError: "Balansingizda pul yo'q. Balansni to'ldirish uchun mahalla administratoriga murojaat qiling.",
    });

    // Haqiqiy sabab bannerda ko'rinadi.
    expect(screen.getByRole('alert').textContent).toMatch(/Balansingizda pul yo'q/);
    // Ekran umumiy ErrorState'ga ALMASHMAGAN — do'kon nomi hali ko'rinadi.
    expect(screen.getByText("Test Do'kon")).toBeTruthy();
  });

  it('error (yuklash xatosi) bo\'lsa — butun ekran ErrorState\'ga almashadi', () => {
    setup({ error: 'Server javob bermadi', actionError: null });

    expect(screen.queryByText("Test Do'kon")).toBeNull();
  });
});
