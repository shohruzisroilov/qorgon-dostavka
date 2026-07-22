import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useOrderAlertLoop } from '../src/hooks/useOrderAlertLoop';

/**
 * Javobsiz buyurtma/taklif uchun takrorlanuvchi ovoz.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu test bor
 *
 *  Telegram push bildirishnomasi o'chiq bo'lishi yoki ilova ochiq
 *  turgan holatda ham e'tibordan chetda qolishi mumkin — shuning
 *  uchun mini-app javobsiz buyurtma bor ekan ovozni O'ZI takrorlab
 *  turadi. Bu testlar ikkita muhim qoidani mahkamlaydi:
 *
 *    1. Son 0 dan katta ekan — chalinadi, TAKRORLANADI.
 *    2. Son 0 ga tushgan zahoti (qabul/rad etilgach) — DARHOL to'xtaydi.
 *
 *  jsdom `HTMLMediaElement.play()`ni implement qilmaydi, shuning
 *  uchun bu yerda qo'lda stub qilingan.
 * ══════════════════════════════════════════════════════════════════════
 */

beforeEach(() => {
  vi.useFakeTimers();
  window.HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  window.HTMLMediaElement.prototype.pause = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useOrderAlertLoop', () => {
  it('son 0 bo\'lganda hech narsa chalmaydi', () => {
    renderHook(() => useOrderAlertLoop(0));
    vi.advanceTimersByTime(20_000);
    expect(window.HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it('son 0 dan katta bo\'lsa DARHOL chaladi va TAKRORLAYDI', () => {
    renderHook(() => useOrderAlertLoop(1));

    // Darhol — birinchi chaqiriq kutmasdan.
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(4500);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(4500);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(3);
  });

  it('son 0 ga tushganda DARHOL to\'xtaydi', () => {
    const { rerender } = renderHook(({ count }) => useOrderAlertLoop(count), {
      initialProps: { count: 1 },
    });

    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    rerender({ count: 0 });

    // Sikl to'xtagan — vaqt o'tsa ham qo'shimcha chaqiriq bo'lmaydi.
    vi.advanceTimersByTime(20_000);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it('unmount bo\'lganda sikl to\'xtaydi (xotira sizib chiqmaydi)', () => {
    const { unmount } = renderHook(() => useOrderAlertLoop(1));
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);

    unmount();
    vi.advanceTimersByTime(20_000);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });
});
