import { useCallback, useEffect, useState } from 'react';
import {
  addToHomeScreen,
  checkHomeScreenStatus,
  isInsideTelegram,
  onHomeScreenAdded,
  supportsHomeScreen,
} from '../telegram/telegram';

/**
 * "Ilovani telefon ekraniga qo'shing" taklifi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega taklif, majburlash emas
 *
 *  Telegram so'rovini ilova ochilishi bilan avtomatik chiqarish mumkin
 *  edi, lekin u tizim dialogi: kutilmaganda chiqsa odam nima
 *  so'ralayotganini o'qimasdan "yo'q" bosadi va Telegram uni boshqa
 *  ko'rsatmaydi. Shuning uchun avval o'z bannerimiz sababni tushuntiradi,
 *  tizim dialogi esa foydalanuvchi ROZI bo'lgandan keyin ochiladi.
 *
 *  Takrorlash siyosati:
 *    qo'shilgan          → boshqa hech qachon so'ralmaydi;
 *    "keyinroq" bosildi  → 7 kundan keyin;
 *    dialog ochildi-yu
 *    tasdiq kelmadi      → 3 kundan keyin (rad etilgan bo'lishi mumkin).
 *
 *  Telegram "rad etildi" hodisasini YUBORMAYDI — faqat `homeScreenAdded`
 *  keladi. Shuning uchun ikkinchi holat vaqt bilan hal qilinadi.
 * ══════════════════════════════════════════════════════════════════════
 */

const ADDED_KEY = 'qd.homescreen.added';
const SNOOZE_KEY = 'qd.homescreen.snoozeUntil';

const DAY_MS = 24 * 60 * 60 * 1000;
const DISMISS_DAYS = 7;
const AFTER_PROMPT_DAYS = 3;

/**
 * Telegram webview'da `localStorage` bloklangan bo'lishi mumkin —
 * o'qish/yozish u yerda otiladi. Bunda taklif shunchaki har safar
 * ko'rinadi; bu ishlamay qolishdan yaxshiroq.
 */
function readSnoozeUntil(): number {
  try {
    if (window.localStorage.getItem(ADDED_KEY) === '1') return Number.POSITIVE_INFINITY;
    return Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0);
  } catch {
    return 0;
  }
}

function writeSnooze(days: number): void {
  try {
    window.localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * DAY_MS));
  } catch {
    // Saqlab bo'lmasa — keyingi ochilishda yana ko'rinadi.
  }
}

function writeAdded(): void {
  try {
    window.localStorage.setItem(ADDED_KEY, '1');
    window.localStorage.removeItem(SNOOZE_KEY);
  } catch {
    // Yuqoridagi kabi.
  }
}

export interface HomeScreenPrompt {
  /** Banner ko'rsatilsinmi. */
  visible: boolean;
  /** Telegram'ning "qo'shish" dialogini ochadi. */
  add: () => void;
  /** "Keyinroq" — bannerni yopadi va bir muddat so'ramaydi. */
  dismiss: () => void;
}

export function useHomeScreenPrompt(): HomeScreenPrompt {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Brauzerda ishlab chiqish paytida taklifning ma'nosi yo'q.
    if (!isInsideTelegram() || !supportsHomeScreen()) return;
    if (Date.now() < readSnoozeUntil()) return;

    let cancelled = false;

    void checkHomeScreenStatus().then((status) => {
      if (cancelled) return;

      if (status === 'added') {
        // Boshqa qurilmada qo'shilgan bo'lishi ham mumkin — belgilab
        // qo'yamiz, keyingi ochilishlarda tekshiruv ham qilinmaydi.
        writeAdded();
        return;
      }

      // `unsupported` — ko'rsatmaymiz. `missed` va `unknown` — ko'rsatamiz.
      if (status !== 'unsupported') setVisible(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Qo'shilgani tasdiqlansa banner darhol yo'qoladi — foydalanuvchi
  // allaqachon bajargan ishni yana so'rab turish g'ashga tegadi.
  useEffect(() => {
    if (!visible) return;

    return onHomeScreenAdded(() => {
      writeAdded();
      setVisible(false);
    });
  }, [visible]);

  const add = useCallback(() => {
    // Tasdiq kelmasa (rad etildi yoki hodisa yo'qoldi) — bir muddat
    // so'ramaymiz. Tasdiq kelsa yuqoridagi effekt buni bekor qiladi.
    writeSnooze(AFTER_PROMPT_DAYS);
    addToHomeScreen();
    setVisible(false);
  }, []);

  const dismiss = useCallback(() => {
    writeSnooze(DISMISS_DAYS);
    setVisible(false);
  }, []);

  return { visible, add, dismiss };
}
