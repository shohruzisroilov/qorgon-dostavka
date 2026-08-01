import { useEffect, useState } from 'react';
import { RealtimeEvent } from '@qorgon/types';
import type {
  BalanceChangedPayload,
  OrderEventPayload,
  OrderStatusChangedPayload,
  OrderTimerPayload,
} from '@qorgon/types';
import { useRealtime, type RealtimeStatus } from './useRealtime';
import { haptic } from '../telegram/telegram';

export interface LiveNotification {
  message: string;
  sub: string;
}

let globalAudioCtx: AudioContext | null = null;

function initGlobalAudioContext() {
  if (globalAudioCtx) return;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    globalAudioCtx = new AudioContextClass();
  } catch (err) {
    console.error('Failed to initialize AudioContext', err);
  }
}

function unlockAudioContext() {
  initGlobalAudioContext();
  if (globalAudioCtx && globalAudioCtx.state === 'suspended') {
    globalAudioCtx.resume().then(() => {
      // Play a short silent buffer to fully wake up iOS Web Audio
      const osc = globalAudioCtx!.createOscillator();
      const gain = globalAudioCtx!.createGain();
      gain.gain.value = 0.0001; // Silent
      osc.connect(gain);
      gain.connect(globalAudioCtx!.destination);
      osc.start(0);
      osc.stop(0.01);
    }).catch((err) => {
      console.warn('AudioContext resume failed:', err);
    });
  }
}

/**
 * Ovoz FAQAT yangi buyurtma va yangi yetkazish taklifida chalinadi.
 *
 * Bekor qilish, rad etish, muddat tugashi — sodir bo'lib bo'lgan
 * ishlar: ular javob talab qilmaydi va banner bilan cheklanadi.
 * Ilgari hammasi chalinardi, natijada do'konchi har signalda
 * telefonga qarab, haqiqiy buyurtmani ajrata olmay qolardi.
 *
 * `info` naqshi ATAYLAB saqlanadi: chaqiruvchilar niyatini
 * yo'qotmaydi va qaror bitta joyda — shu yerda — turadi.
 */
function playNotificationSound(pattern: 'new-order' | 'info' = 'info') {
  if (pattern !== 'new-order') return;

  try {
    if (!globalAudioCtx) {
      initGlobalAudioContext();
    }
    const ctx = globalAudioCtx;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const playNote = (frequency: number, startTime: number, duration: number, volume = 0.25) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(frequency, startTime);

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime);
      osc.stop(startTime + duration);
    };

    const now = ctx.currentTime;
    if (pattern === 'new-order') {
      // Premium rising chime for critical alerts
      playNote(523.25, now, 0.45, 0.28);
      playNote(659.25, now + 0.12, 0.45, 0.28);
      playNote(783.99, now + 0.24, 0.5, 0.28);
    } else {
      // Soft informative beep
      playNote(659.25, now, 0.3, 0.15);
      playNote(783.99, now + 0.1, 0.35, 0.15);
    }
  } catch (err) {
    console.error('Notification sound failed to play', err);
  }
}

/**
 * Kuryerga ko'rsatiladigan summa — kiritilgan bo'lsa.
 *
 * Do'kon summani buyurtmani tayyorlaganda kiritadi, lekin kuryerni
 * undan OLDIN ham biriktirishi mumkin. O'shanda summa 0 bo'ladi va
 * uni ko'rsatish kuryerni "tekin ish" degan xulosaga olib kelardi.
 */
function amountSuffix(totalAmount: string): string {
  return Number(totalAmount) > 0 ? ` · ${totalAmount} so'm` : '';
}

/**
 * Real-time hodisalarni ilova holatiga bog'laydi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega alohida hook
 *
 *  Bu qism ilovaning qolgan holatidan MUSTAQIL: u serverdan kelgan
 *  hodisani oladi va ikki narsa qiladi — bildirishnoma ko'rsatadi
 *  yoki ma'lumotni qayta yuklashni so'raydi.
 *
 *  Uni ajratish `useAppState` dan 120 qatorni oladi va, muhimi,
 *  hodisa turlari ro'yxatini bitta ekranda ko'rinadigan qiladi.
 *  Yangi hodisa qo'shilganda uni qayerga yozish kerakligi shubhasiz.
 * ══════════════════════════════════════════════════════════════════════
 *
 * @param onRefresh Ma'lumotni qayta yuklash. Hook o'zi yuklamaydi —
 *                  u nima yuklanishini bilmaydi va bilishi ham kerak emas.
 */
export function useLiveUpdates(params: {
  accessToken: string | null;
  role: string | undefined;
  onRefresh: () => void;
}): {
  realtimeStatus: RealtimeStatus;
  liveNotification: LiveNotification | null;
  setLiveNotification: (n: LiveNotification | null) => void;
  /** Tasdiqlash taymeri: orderId → qolgan soniya. */
  orderTimers: Record<string, number>;
} {
  const { accessToken, role, onRefresh } = params;

  const [liveNotification, setLiveNotification] = useState<LiveNotification | null>(null);
  const [orderTimers, setOrderTimers] = useState<Record<string, number>>({});

  // Ekranga birinchi teginishda ovoz tizimini (AudioContext) unlock qilish va
  // fonga o'tib qaytganda holatni qayta yangilash
  useEffect(() => {
    const unlock = () => {
      unlockAudioContext();
      document.removeEventListener('click', unlock);
      document.removeEventListener('touchstart', unlock);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        unlockAudioContext();
        onRefresh();
      }
    };
    document.addEventListener('click', unlock);
    document.addEventListener('touchstart', unlock);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('click', unlock);
      document.removeEventListener('touchstart', unlock);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [onRefresh]);

  // Ulanish, qayta ulanish va tiklash mantiqi `useRealtime` ichida.
  const { status: realtimeStatus } = useRealtime({
    accessToken,
    role,
    handlers: {
      onEvent: (type, data) => {
        // Payload shakli `@qorgon/types` da server bilan BIRGA e'lon
        // qilingan — shuning uchun bu yerda `any` emas, aniq tip
        // ishlatiladi. Nom o'zgarsa, typecheck shu yerda qizaradi.
        const payload = data as OrderEventPayload &
          OrderStatusChangedPayload &
          OrderTimerPayload &
          BalanceChangedPayload;

        switch (type) {
          case RealtimeEvent.STORE_ORDER_RECEIVED:
            setLiveNotification({
              message: 'Yangi buyurtma keldi!',
              sub: `${payload.customerName ?? 'Mijoz'} · tasdiqlash muddati ketmoqda.`,
            });
            playNotificationSound('new-order');
            haptic.success();
            onRefresh();
            break;

          case RealtimeEvent.STORE_ORDER_ACCEPTED:
            setLiveNotification({
              message: 'Do\'kon buyurtmani qabul qildi!',
              // Narx telefonda kelishiladi — bu yerda summa ko'rsatilsa
              // (u har doim 0) mijozni chalg'itadi.
              sub: `«${payload.storeName}» tez orada qo'ng'iroq qiladi.`,
            });
            playNotificationSound('info');
            haptic.tap();
            onRefresh();
            break;

          case RealtimeEvent.COURIER_ORDER_ASSIGNED:
            setLiveNotification({
              message: 'Sizga yangi buyurtma biriktirildi!',
              sub: `Do'kon: ${payload.storeName}${amountSuffix(payload.totalAmount)}`,
            });
            playNotificationSound('new-order');
            haptic.success();
            onRefresh();
            break;

          case RealtimeEvent.COURIER_ORDER_ACCEPTED:
            setLiveNotification({
              message: 'Kuryer buyurtmani qabul qildi!',
              sub: `Kuryer: ${payload.courierName}`,
            });
            playNotificationSound('info');
            haptic.tap();
            onRefresh();
            break;

          case RealtimeEvent.COURIER_ORDER_REJECTED:
            setLiveNotification({
              message: 'Kuryer buyurtmani rad etdi!',
              sub: 'Buyurtma yana bo\'sh — yangi kuryer izlanmoqda.',
            });
            playNotificationSound('info');
            haptic.warning();
            onRefresh();
            break;

          case RealtimeEvent.ORDER_TIMER_TICK:
            // Bu event tez-tez keladi — bildirishnoma ko'rsatilmaydi,
            // faqat countdown yangilanadi.
            setOrderTimers((prev) => ({
              ...prev,
              [payload.orderId]: payload.remainingSeconds,
            }));
            break;

          case RealtimeEvent.ORDER_TIMER_EXPIRED:
            setLiveNotification({
              message: 'Buyurtma muddati tugadi!',
              sub: 'Javob berilmagani uchun avtomatik bekor qilindi.',
            });
            playNotificationSound('info');
            haptic.error();
            setOrderTimers((prev) => {
              const next = { ...prev };
              delete next[payload.orderId];
              return next;
            });
            onRefresh();
            break;

          case RealtimeEvent.BALANCE_CHANGED:
            // Balans past bo'lsa do'kon yangi buyurtma qabul qila
            // olmaydi — buni darhol ko'rsatish kerak.
            if (!payload.isSufficient) {
              setLiveNotification({
                message: 'Balans chegaradan pastga tushdi!',
                sub: 'Yangi buyurtmalar qabul qilinmaydi. Balansni to\'ldiring.',
              });
              playNotificationSound('info');
              haptic.warning();
            }
            onRefresh();
            break;

          case RealtimeEvent.STORE_ORDER_REJECTED:
            // Buyurtma to'xtadi — mijoz uchun bu eng muhim xabar, va
            // SABABSIZ u foydasiz: do'kon nima uchun to'xtatganini
            // bilmagan mijoz baribir qo'ng'iroq qiladi. Ilgari bu
            // hodisa jimgina yangilanish qilardi va sabab faqat
            // buyurtma tafsilotini ochgandagina ko'rinardi.
            setLiveNotification({
              message: 'Buyurtma bekor qilindi',
              sub: payload.reason
                ? `Sabab: ${payload.reason}`
                : `«${payload.storeName}» buyurtmani qabul qilmadi.`,
            });
            playNotificationSound('info');
            haptic.warning();
            onRefresh();
            break;

          case RealtimeEvent.COURIER_POOL_CHANGED:
            // Mahalladagi takliflar o'zgardi (bittasi qabul qildi, yangisi
            // paydo bo'ldi yoki muddati tugadi). Ro'yxatni jimgina qayta
            // yuklaymiz — begona kuryer olgan taklif bizda osilib
            // qolmasin. Ovoz kerak bo'lsa, `useOrderAlertLoop` uni
            // yangilangan takliflar soni bo'yicha o'zi boshqaradi.
            onRefresh();
            break;

          case RealtimeEvent.ORDER_STATUS_CHANGED:
          case RealtimeEvent.ORDER_CREATED:
            onRefresh();
            break;
        }
      },
      // Uzilishdan keyin server buferi yetmagan bo'lishi mumkin —
      // holatni butunlay qaytadan yuklaymiz.
      onResync: () => onRefresh(),
    },
  });


  // Server tick'lari 30 soniyada bir keladi — orasini o'zimiz sanaymiz,
  // aks holda countdown sakrab turgandek ko'rinardi. Har tick'da server
  // qiymati ustidan yozadi, ya'ni mahalliy hisob chalg'itmaydi.
  const hasActiveTimers = Object.keys(orderTimers).length > 0;

  useEffect(() => {
    if (!hasActiveTimers) return;

    const id = setInterval(() => {
      setOrderTimers((prev) => {
        const next: Record<string, number> = {};
        for (const [orderId, seconds] of Object.entries(prev)) {
          if (seconds > 0) next[orderId] = seconds - 1;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(id);
  }, [hasActiveTimers]);

  return { realtimeStatus, liveNotification, setLiveNotification, orderTimers };
}
