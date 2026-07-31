import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

/**
 * "Ilovani telefon ekraniga qo'shing" taklifining ko'rinish qoidalari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Muammo: mijozlar botga a'zo, lekin uni chat ro'yxatidagi o'nlab
 *  guruh orasidan TOPOLMAYAPTI. Bosh ekrandagi ikonka buni hal qiladi,
 *  lekin taklifning o'zi bezorilikka aylanmasligi kerak: har ochilishda
 *  chiqaversa, odam uni o'qimasdan yopishni o'rganib oladi va imkoniyat
 *  butunlay yo'qoladi.
 *
 *  Shuning uchun bu yerda ikki tomon ham mahkamlanadi — taklif KERAK
 *  bo'lganda chiqishi, va KERAK BO'LMAGANDA chiqmasligi.
 * ══════════════════════════════════════════════════════════════════════
 */

const telegram = {
  isInsideTelegram: vi.fn(() => true),
  supportsHomeScreen: vi.fn(() => true),
  checkHomeScreenStatus: vi.fn(async () => 'missed' as string),
  addToHomeScreen: vi.fn(),
  onHomeScreenAdded: vi.fn(() => () => {}),
};

vi.mock('../src/telegram/telegram', () => telegram);

// Mock e'lon qilingandan KEYIN import — aks holda haqiqiy modul yuklanadi.
const { useHomeScreenPrompt } = await import('../src/hooks/useHomeScreenPrompt');

beforeEach(() => {
  window.localStorage.clear();
  telegram.isInsideTelegram.mockReturnValue(true);
  telegram.supportsHomeScreen.mockReturnValue(true);
  telegram.checkHomeScreenStatus.mockResolvedValue('missed');
  telegram.addToHomeScreen.mockClear();
  telegram.onHomeScreenAdded.mockClear().mockReturnValue(() => {});
});

describe('useHomeScreenPrompt — qachon ko\'rinadi', () => {
  it('ilova qo\'shilmagan bo\'lsa — taklif ko\'rinadi', async () => {
    const { result } = renderHook(() => useHomeScreenPrompt());

    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  it('holat noaniq bo\'lsa ham ko\'rinadi', async () => {
    // Ba'zi mijozlar javob bermaydi. Ko'rsatmaslikning zarari
    // (odam ilovani topolmaydi) ortiqcha taklifnikidan katta.
    telegram.checkHomeScreenStatus.mockResolvedValue('unknown');

    const { result } = renderHook(() => useHomeScreenPrompt());

    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  it('allaqachon qo\'shilgan bo\'lsa — ko\'rinmaydi va boshqa so\'ralmaydi', async () => {
    telegram.checkHomeScreenStatus.mockResolvedValue('added');

    const { result } = renderHook(() => useHomeScreenPrompt());

    await waitFor(() => expect(telegram.checkHomeScreenStatus).toHaveBeenCalled());
    expect(result.current.visible).toBe(false);

    // Keyingi ochilishda Telegram'dan umuman so'ralmaydi.
    telegram.checkHomeScreenStatus.mockClear();
    renderHook(() => useHomeScreenPrompt());
    expect(telegram.checkHomeScreenStatus).not.toHaveBeenCalled();
  });

  it('mijoz qo\'llab-quvvatlamasa — ko\'rinmaydi', async () => {
    telegram.supportsHomeScreen.mockReturnValue(false);

    const { result } = renderHook(() => useHomeScreenPrompt());

    expect(result.current.visible).toBe(false);
    expect(telegram.checkHomeScreenStatus).not.toHaveBeenCalled();
  });

  it('Telegram tashqarisida (brauzerda) — ko\'rinmaydi', async () => {
    telegram.isInsideTelegram.mockReturnValue(false);

    const { result } = renderHook(() => useHomeScreenPrompt());

    expect(result.current.visible).toBe(false);
  });
});

describe('useHomeScreenPrompt — takrorlash siyosati', () => {
  it('"Keyinroq" bosilsa — banner yopiladi va qayta so\'ralmaydi', async () => {
    const { result } = renderHook(() => useHomeScreenPrompt());
    await waitFor(() => expect(result.current.visible).toBe(true));

    act(() => result.current.dismiss());
    expect(result.current.visible).toBe(false);

    // Yangi sessiya — hali muddat o'tmagan.
    telegram.checkHomeScreenStatus.mockClear();
    const second = renderHook(() => useHomeScreenPrompt());
    expect(second.result.current.visible).toBe(false);
    expect(telegram.checkHomeScreenStatus).not.toHaveBeenCalled();
  });

  it('"Qo\'shish" bosilsa — Telegram dialogi ochiladi', async () => {
    const { result } = renderHook(() => useHomeScreenPrompt());
    await waitFor(() => expect(result.current.visible).toBe(true));

    act(() => result.current.add());

    expect(telegram.addToHomeScreen).toHaveBeenCalledTimes(1);
    expect(result.current.visible).toBe(false);
  });

  it('dialog rad etilsa — bir muddat so\'ralmaydi, keyin yana chiqadi', async () => {
    // Telegram "rad etildi" hodisasini YUBORMAYDI, shuning uchun
    // "qo'shish" bosilishining o'zi vaqtinchalik jimlik boshlaydi.
    const { result } = renderHook(() => useHomeScreenPrompt());
    await waitFor(() => expect(result.current.visible).toBe(true));

    act(() => result.current.add());

    const snoozeUntil = Number(window.localStorage.getItem('qd.homescreen.snoozeUntil'));
    expect(snoozeUntil).toBeGreaterThan(Date.now());
    // "Keyinroq" (7 kun) dan qisqaroq: odam dialogni ko'rgan, lekin
    // ataylab rad etmagan bo'lishi ham mumkin.
    expect(snoozeUntil).toBeLessThan(Date.now() + 7 * 24 * 60 * 60 * 1000);
  });

  it('qo\'shilgani tasdiqlansa — abadiy belgilanadi', async () => {
    let confirm: (() => void) | null = null;
    telegram.onHomeScreenAdded.mockImplementation((cb: () => void) => {
      confirm = cb;
      return () => {};
    });

    const { result } = renderHook(() => useHomeScreenPrompt());
    await waitFor(() => expect(result.current.visible).toBe(true));

    act(() => confirm!());

    expect(result.current.visible).toBe(false);
    expect(window.localStorage.getItem('qd.homescreen.added')).toBe('1');
    // Vaqtinchalik jimlik emas, butunlay tugagan.
    expect(window.localStorage.getItem('qd.homescreen.snoozeUntil')).toBeNull();
  });
});
