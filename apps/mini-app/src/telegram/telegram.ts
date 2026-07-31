/**
 * Telegram WebApp SDK ko'prigi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Ilgari SDK'dan FAQAT `initData` olinardi — ya'ni ilova Telegram
 *  ichida oddiy veb-sayt bo'lib turardi. Bu ko'rinib turadi:
 *  foydalanuvchi Telegram'ni tungi rejimda ishlatsa, oq ilova ochilardi;
 *  asosiy tugma sahifa ichida qolib, klaviatura ochilganda yashirinardi;
 *  orqaga qaytish Telegram'ning odatiy tugmasi bilan ishlamasdi.
 *
 *  Bu modul o'sha bo'shliqni yopadi. Telegram tashqarisida (brauzerda
 *  ishlab chiqish paytida) hamma narsa jimgina o'chadi — `tg()` null
 *  qaytaradi va chaqiruvlar hech nima qilmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */

interface TelegramThemeParams {
  bg_color?: string;
  secondary_bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
}

interface TelegramMainButton {
  setText(text: string): TelegramMainButton;
  show(): TelegramMainButton;
  hide(): TelegramMainButton;
  enable(): TelegramMainButton;
  disable(): TelegramMainButton;
  showProgress(leaveActive?: boolean): TelegramMainButton;
  hideProgress(): TelegramMainButton;
  setParams(params: { color?: string; text_color?: string }): TelegramMainButton;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

interface TelegramBackButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface TelegramWebApp {
  initData: string;
  colorScheme: 'light' | 'dark';
  themeParams: TelegramThemeParams;
  viewportStableHeight: number;
  MainButton: TelegramMainButton;
  BackButton: TelegramBackButton;
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  ready(): void;
  expand(): void;
  close(): void;
  showConfirm(message: string, cb: (confirmed: boolean) => void): void;
  onEvent(event: string, cb: () => void): void;
  offEvent(event: string, cb: () => void): void;
}

export function tg(): TelegramWebApp | null {
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp ?? null;
}

export function isInsideTelegram(): boolean {
  // `initData` bo'sh bo'lsa — SDK yuklangan, lekin biz Telegram ichida
  // emasmiz (brauzerda ochilgan).
  return !!tg()?.initData;
}

// ═══════════════════════════════════════════════════════════════════
// MAVZU
// ═══════════════════════════════════════════════════════════════════

/**
 * Telegram mavzusini dizayn tokenlariga bog'laydi.
 *
 * Mini App to'liq qora va och ko'k ranglaridan iborat bo'lishi uchun
 * majburiy tartibda dark rejim va obsidian black fon belgilab qo'yiladi.
 */
export function applyTelegramTheme(): void {
  const app = tg();
  const root = document.documentElement;
  root.dataset.theme = 'dark';

  if (!app) return;

  // Telegram WebApp top bar va background ranglarini ham qora rangga o'tkazamiz
  try {
    const tgApp = app as unknown as { setHeaderColor?: (c: string) => void; setBackgroundColor?: (c: string) => void };
    if (tgApp.setHeaderColor) tgApp.setHeaderColor('#08090a');
    if (tgApp.setBackgroundColor) tgApp.setBackgroundColor('#08090a');
  } catch {
    // Ignore if not supported in older WebApp SDK versions
  }
}

/**
 * Telegram interfeysi egallagan joyni tokenlarga yozadi.
 *
 * Ularsiz sarlavha Telegram paneli ostida qolib ketadi va pastdagi
 * kontent tizim indikatori bilan kesishadi.
 */
export function applySafeArea(): void {
  const app = tg();
  const root = document.documentElement;

  if (!app) {
    root.style.setProperty('--tg-top', '0px');
    root.style.setProperty('--tg-bottom', 'env(safe-area-inset-bottom, 0px)');
    return;
  }

  root.style.setProperty('--tg-top', '0px');
  root.style.setProperty('--tg-bottom', 'env(safe-area-inset-bottom, 8px)');
}

/** Ilova ishga tushganda bir marta chaqiriladi. */
export function initTelegram(): void {
  const app = tg();
  if (!app) {
    applySafeArea();
    return;
  }

  app.ready();
  app.expand();
  applyTelegramTheme();
  applySafeArea();

  // Foydalanuvchi Telegram mavzusini almashtirsa, ilova ham darhol
  // o'zgaradi — qayta ochish talab qilinmaydi.
  app.onEvent('themeChanged', applyTelegramTheme);
  app.onEvent('viewportChanged', applySafeArea);
}

// ═══════════════════════════════════════════════════════════════════
// HAPTIC
// ═══════════════════════════════════════════════════════════════════

/**
 * Tebranish.
 *
 * Kuryer uchun bu haqiqiy foyda: telefon cho'ntakda turganda ham yangi
 * taklif kelganini sezadi. Shuning uchun tebranish faqat MUHIM
 * voqealarda — har bir bosishda emas, aks holda u shovqinga aylanadi
 * va foydalanuvchi e'tibor bermay qo'yadi.
 */
export const haptic = {
  success(): void {
    tg()?.HapticFeedback?.notificationOccurred('success');
  },
  error(): void {
    tg()?.HapticFeedback?.notificationOccurred('error');
  },
  warning(): void {
    tg()?.HapticFeedback?.notificationOccurred('warning');
  },
  tap(): void {
    tg()?.HapticFeedback?.impactOccurred('light');
  },
};

// ═══════════════════════════════════════════════════════════════════
// TASDIQLASH
// ═══════════════════════════════════════════════════════════════════

/**
 * Native tasdiqlash dialogi.
 *
 * Telegram'ning o'z dialogini ishlatamiz, o'z modalimizni emas: u
 * tizim darajasida chiqadi, foydalanuvchi uni taniydi va uni
 * "sayt oynasi" deb o'ylamaydi. Telegram tashqarisida `confirm()` ga
 * tushadi.
 */
export function confirmAction(message: string): Promise<boolean> {
  const app = tg();

  if (!app) {
    return Promise.resolve(window.confirm(message));
  }

  return new Promise((resolve) => {
    app.showConfirm(message, resolve);
  });
}
