import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { OrderStatus } from '@qorgon/types';
import { OrderCard, type OrderView } from '../src/screens/shared';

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
