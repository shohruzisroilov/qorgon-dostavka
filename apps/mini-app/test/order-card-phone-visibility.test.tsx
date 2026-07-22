import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrderStatus } from '@qorgon/types';
import { OrderCard, PhoneLink, type OrderView } from '../src/screens/shared';

/**
 * `OrderCard` dagi do'kon telefoni — faqat MIJOZGA ko'rinishi kerak.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  `OrderCard` uch xil ekranda (mijoz, do'konchi, kuryer) qayta
 *  ishlatiladi. Do'kon telefonini shu kartaga qo'shganda ATAYLAB
 *  emas, PARAMETRSIZ chiqarilgan edi — natijada do'konchi o'z
 *  buyurtmasini ko'rganda O'ZINING telefon raqamini ko'rardi, bu
 *  ma'nosiz. `showStorePhone` bayrog'i shuni oldini oladi: sukut
 *  bo'yicha YASHIRIN, faqat mijoz ekrani ochiq so'raydi.
 * ══════════════════════════════════════════════════════════════════════
 */

afterEach(cleanup);

const baseOrder: OrderView = {
  id: 'o1',
  orderCode: '111111',
  status: OrderStatus.STORE_ACCEPTED,
  storeName: "Test Do'kon",
  storePhone: '+998901234567',
  totalAmount: '0',
  createdAt: new Date().toISOString(),
};

describe('OrderCard — do\'kon telefoni', () => {
  it('showStorePhone berilmasa (do\'konchi/kuryer ekrani) — KO\'RINMAYDI', () => {
    render(<OrderCard order={baseOrder} />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('showStorePhone=true bo\'lsa (mijoz ekrani) — KO\'RINADI', () => {
    render(<OrderCard order={baseOrder} showStorePhone />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('tel:+998901234567');
  });

  it('do\'kon telefoni yo\'q bo\'lsa (hali javob berilmagan) — showStorePhone=true bo\'lsa ham ko\'rinmaydi', () => {
    render(<OrderCard order={{ ...baseOrder, storePhone: null }} showStorePhone />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('PhoneLink — nusxalash tugmasi', () => {
  it('bosilganda raqamni clipboard\'ga nusxalaydi (qo\'ng\'iroqqa o\'tmasdan)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    // `userEvent.setup()` o'zining clipboard stub'ini o'rnatadi — agar
    // buni bizning mock'imizdan OLDIN chaqirsak, u bizni bosib ketadi.
    // Shuning uchun mock aynan shundan KEYIN qo'yiladi.
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<PhoneLink phone="+998901234567" />);

    await user.click(screen.getByRole('button', { name: /Nusxalash/i }));

    expect(writeText).toHaveBeenCalledWith('+998901234567');
  });
});
