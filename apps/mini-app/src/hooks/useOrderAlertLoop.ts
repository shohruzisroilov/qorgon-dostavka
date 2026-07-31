import { useEffect, useRef } from 'react';

const CHIME_URL = '/order-announce-chime.mp3';
/** Har necha millisekundda qayta chalinadi — mp3 o'zi ~1s. */
const REPEAT_MS = 4500;

/**
 * Javobsiz buyurtma/taklif bor ekan, ovozni TAKRORLAB chaladi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bitta hodisaga emas, RO'YXAT holatiga bog'langan
 *
 *  "Yangi buyurtma keldi" hodisasi faqat BIR MARTA keladi — agar shu
 *  payt WebSocket uzilgan yoki hodisa o'tkazib yuborilgan bo'lsa,
 *  ovoz umuman chiqmay qolardi. Bu hook esa `alertCount` ni (masalan,
 *  "Javob kutilmoqda" ro'yxatidagi buyurtmalar soni) kuzatadi: son
 *  0 dan katta ekan davom etadi, foydalanuvchi qabul yoki rad etib
 *  ro'yxat bo'shagach — o'zi to'xtaydi. Sahifa qayta yuklansa yoki
 *  qayta ulansa ham, hali javobsiz buyurtma bo'lsa ovoz baribir
 *  ishga tushadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function useOrderAlertLoop(alertCount: number): void {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const intervalRef = useRef<number | null>(null);
  const isAlerting = alertCount > 0;

  useEffect(() => {
    const stop = () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    if (!isAlerting) {
      stop();
      return;
    }

    if (!audioRef.current) {
      audioRef.current = new Audio(CHIME_URL);
    }

    const play = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = 0;
      // `Promise.resolve()` bilan o'ralgan: `HTMLMediaElement.play()`
      // haqiqiy brauzerda promise qaytaradi, lekin ba'zi muhitlarda
      // (masalan jsdom) `undefined` qaytarishi mumkin — `.catch` shu
      // holatda to'g'ridan-to'g'ri chaqirilsa yiqiladi.
      Promise.resolve(audio.play()).catch(() => {
        // Foydalanuvchi hali ekranga tegmagan bo'lishi mumkin —
        // brauzer birinchi tovushni bloklaydi. Keyingi tsiklda
        // (yoki birinchi tegishdan keyin) qayta urinamiz.
      });
    };

    play();
    intervalRef.current = window.setInterval(play, REPEAT_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stop();
      } else if (document.visibilityState === 'visible' && isAlerting) {
        play();
        if (intervalRef.current === null) {
          intervalRef.current = window.setInterval(play, REPEAT_MS);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAlerting]);
}
