import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Telegram tugmalari jsdom'da mavjud emas.
 *
 * Ekranda `<form>` elementi yo'q — yuborish Telegram'ning MainButton'i
 * orqali bo'ladi. Shuning uchun hook mock qilinadi va u bergan
 * `onClick` ni testda o'zimiz chaqiramiz.
 */
let mainButtonClick: (() => void) | null = null;

vi.mock('../src/telegram/useTelegramButtons', () => ({
  useMainButton: (params: { onClick?: () => void }) => {
    mainButtonClick = params.onClick ?? null;
  },
  useBackButton: () => {},
}));

vi.mock('../src/telegram/telegram', () => ({
  haptic: { tap: () => {}, success: () => {}, error: () => {} },
}));

import { CreateOrderScreen } from '../src/screens/CreateOrderScreen';

/**
 * Buyurtma formasi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Forma `react-hook-form` ga o'tkazildi. U qiymatlarni `ref` orqali
 *  DOM'dan o'qiydi, ya'ni `@qorgon/design` dagi `Field` komponenti
 *  `ref` ni ichki `<input>` ga UZATISHI shart.
 *
 *  Agar uzatmasa, TypeScript hech narsa demaydi va ekran ham normal
 *  ko'rinadi — faqat yuborilganda qiymatlar bo'sh chiqadi. Bu jimgina
 *  buziladigan bog'lanish, shuning uchun test bilan mahkamlangan.
 *
 *  Validatsiya `createOrderSchema` dan keladi (server bilan bitta
 *  manba), shuning uchun bu test qoidalarning ham amalda ishlashini
 *  tekshiradi.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Har testdan keyin DOM tozalanadi.
 *
 * Avtomatik tozalash ishlamadi va oqibati chalg'ituvchi edi: ikkinchi
 * test birinchisining maydoniga yozib, "a" o'rniga "Navoiy 12-uya"
 * hosil qilardi — ya'ni qiymat YAROQLI bo'lib chiqib, xato
 * ko'rsatilmasdi. Test o'zining oldingi holatidan buzilardi.
 */
afterEach(() => {
  cleanup();
  mainButtonClick = null;

  // Ekran oxirgi manzilni `localStorage` da eslab qoladi
  // (`rememberAddress`), jsdom esa uni testlar orasida saqlaydi.
  // Tozalanmasa, birinchi test yozgan manzil keyingisiga sizib
  // o'tadi: "a" o'rniga "Navoiy 12-uya" hosil bo'lib, qiymat
  // yaroqli bo'lib qoladi va xato umuman chiqmaydi.
  localStorage.clear();
});

const STORES = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Test Do\'kon', category: 'Oziq-ovqat', address: null },
] as any;

function setup(onSubmit = vi.fn()) {
  render(
    <CreateOrderScreen
      stores={STORES}
      loading={false}
      error={null}
      onBack={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  return onSubmit;
}

describe('CreateOrderScreen', () => {
  it('kiritilgan manzilni onSubmit ga UZATADI', async () => {
    // Bu asosiy tekshiruv: `Field` ref'ni uzatmasa, `deliveryAddress`
    // bo'sh bo'lib qoladi va test yiqiladi.
    const user = userEvent.setup();
    const onSubmit = setup();

    await user.click(screen.getByRole('button', { name: /Test Do'kon/i }));
    await user.type(screen.getByLabelText(/Yetkazish manzili/i), 'Navoiy 12-uy');
    await user.type(screen.getByLabelText(/Izoh/i), 'kechqurun');

    mainButtonClick?.();

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        storeId: STORES[0].id,
        deliveryAddress: 'Navoiy 12-uy',
        customerNote: 'kechqurun',
      }),
    );
  });

  it('juda qisqa manzilni RAD ETADI (sxema qoidasi)', async () => {
    const user = userEvent.setup();
    const onSubmit = setup();

    await user.click(screen.getByRole('button', { name: /Test Do'kon/i }));
    await user.type(screen.getByLabelText(/Yetkazish manzili/i), 'a');

    mainButtonClick?.();

    // Xato matni sxemadan keladi, shuning uchun uni so'zma-so'z
    // tekshirmaymiz — sxema matni o'zgarsa test ham o'zgarishi kerak
    // bo'lardi. Muhimi: xato KO'RSATILDI va forma yuborilmadi.
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/manzil/i);

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('izohsiz ham yuboriladi — u ixtiyoriy', async () => {
    const user = userEvent.setup();
    const onSubmit = setup();

    await user.click(screen.getByRole('button', { name: /Test Do'kon/i }));
    await user.type(screen.getByLabelText(/Yetkazish manzili/i), 'Navoiy 12-uy');

    mainButtonClick?.();

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});
