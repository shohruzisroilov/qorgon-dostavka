import { useEffect, useRef } from 'react';
import { tg } from './telegram';

/**
 * Ekranning asosiy amalini Telegram'ning `MainButton`iga bog'laydi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega o'z tugmamizni chizmaymiz
 *
 *  Telegram'ning tugmasi klaviatura ochilganda uning ustida qoladi va
 *  qurilmaning xavfsiz zonasini o'zi hisobga oladi. Sahifa ichidagi
 *  `position: fixed` tugma esa iOS'da klaviatura ostida yo'qoladi —
 *  bu forma to'ldirayotgan foydalanuvchi uchun jiddiy muammo.
 *
 *  Qo'shimcha: bu har bir ekranda ~60px vertikal joyni bo'shatadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function useMainButton(params: {
  /** `null` — tugma bu ekranda ko'rsatilmaydi. */
  text: string | null;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}): void {
  const { text, disabled, loading } = params;

  // Handler'ni ref'da saqlaymiz: har render'da yangi funksiya kelsa ham
  // Telegram'ga qayta-qayta obuna bo'lmaymiz (u obunalarni yig'ib
  // boradi va bitta bosish bir necha marta ishlagan bo'lardi).
  const onClickRef = useRef(params.onClick);
  onClickRef.current = params.onClick;

  useEffect(() => {
    const app = tg();
    if (!app || !text) return;

    const button = app.MainButton;
    const handler = () => onClickRef.current();

    button.setText(text);
    button.onClick(handler);
    button.show();

    return () => {
      button.offClick(handler);
      button.hide();
    };
  }, [text]);

  useEffect(() => {
    const app = tg();
    if (!app || !text) return;

    const button = app.MainButton;

    if (loading) {
      button.showProgress(true);
      button.disable();
      return;
    }

    button.hideProgress();
    if (disabled) button.disable();
    else button.enable();
  }, [text, disabled, loading]);
}

/**
 * Telegram'ning orqaga tugmasi.
 *
 * Foydalanuvchi mini-app ichida drill-down qilganda aynan shu tugmani
 * qidiradi — ekran ichidagi "← Orqaga" havolasini emas.
 */
export function useBackButton(onBack: (() => void) | null): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const app = tg();
    if (!app || !onBack) return;

    const button = app.BackButton;
    const handler = () => onBackRef.current?.();

    button.onClick(handler);
    button.show();

    return () => {
      button.offClick(handler);
      button.hide();
    };
    // Faqat "bor / yo'q" o'zgarganda qayta ulanadi.
  }, [!onBack]);
}
