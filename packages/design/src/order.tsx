import { useEffect, useState } from 'react';
import { OrderStatus } from '@qorgon/types';
import { CURRENCY_LABEL, ORDER_STATUS_LABEL, orderStatusLabel, formatMoney } from '@qorgon/shared';
import { Badge, type BadgeTone } from './primitives';

/**
 * Buyurtma domeniga xos komponentlar.
 *
 * Bular mini-app va admin panelda BIR XIL ko'rinishi kerak — status
 * badge'i ikki joyda ikki xil rangda bo'lsa, xodim ekranlar orasida
 * o'tganda xato o'qiydi.
 */

// ═══════════════════════════════════════════════════════════════════
// STATUS
// ═══════════════════════════════════════════════════════════════════

/**
 * Bosqichning RANGI.
 *
 * Yozuvning o'zi bu yerda emas — u `@qorgon/shared` dagi
 * `ORDER_STATUS_LABEL` da, chunki admin paneli ham xuddi shu yorliqni
 * ko'rsatadi va ular ikki joyda yashasa muqarrar ravishda ajralib
 * ketadi (aynan shunday bo'lgan edi).
 */
const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  [OrderStatus.NEW]: 'wait',
  [OrderStatus.WAITING_FOR_STORE]: 'wait',
  [OrderStatus.STORE_ACCEPTED]: 'go',
  [OrderStatus.COURIER_SEARCHING]: 'wait',
  [OrderStatus.COURIER_ASSIGNED]: 'wait',
  [OrderStatus.IN_PROGRESS]: 'go',
  [OrderStatus.COMPLETED]: 'done',
  [OrderStatus.CANCELLED]: 'stop',
};

export function StatusBadge({ status, pickedUpAt }: { status: OrderStatus; pickedUpAt?: string | Date | null }) {
  const tone = (status === OrderStatus.IN_PROGRESS && !pickedUpAt) ? 'wait' : STATUS_TONE[status];
  return (
    <Badge tone={tone} dot>
      {orderStatusLabel(status, pickedUpAt)}
    </Badge>
  );
}

export function statusLabel(status: OrderStatus, pickedUpAt?: string | Date | null): string {
  return orderStatusLabel(status, pickedUpAt);
}

// ═══════════════════════════════════════════════════════════════════
// RELAY STRIP — signature element
// ═══════════════════════════════════════════════════════════════════

const RELAY_LABELS = ['Mijoz', "Do'kon", 'Kuryer', "Yo'lda", 'Yetkazildi'] as const;

/**
 * Buyurtma qaysi bosqichda ekanini bildiradi.
 *
 * Qaytadigan son — HOZIR KIMNING NAVBATI (0..4), yoki 5 = hammasi
 * tugadi. Undan kichik indekslar "o'tilgan" deb chiziladi.
 */
function activeSegment(status: OrderStatus, pickedUpAt?: string | Date | null): number {
  switch (status) {
    case OrderStatus.NEW:
    case OrderStatus.WAITING_FOR_STORE:
      return 1; // do'kon javob berishi kerak
    case OrderStatus.STORE_ACCEPTED:
    case OrderStatus.COURIER_SEARCHING:
    case OrderStatus.COURIER_ASSIGNED:
      return 2; // kuryer kerak / kuryer javob berishi kerak
    case OrderStatus.IN_PROGRESS:
      return pickedUpAt ? 3 : 2; // pickedUpAt bo'lsa yo'lda (3), bo'lmasa kuryer do'konga ketyapti (2)
    case OrderStatus.COMPLETED:
      return 5; // hammasi tugadi
    case OrderStatus.CANCELLED:
      return -1; // to'xtagan
  }
}

export interface RelayStripProps {
  status: OrderStatus;
  pickedUpAt?: string | Date | null;
  /** Taymer ketayotgan bo'lsa — faol bo'lim ostida ko'rsatiladi. */
  expiresAt?: string | null;
  /** Bekor qilingan buyurtma qaysi bosqichda to'xtaganini ko'rsatish. */
  stoppedAt?: OrderStatus | null;
}

/**
 * Estafeta chizig'i.
 *
 * ══════════════════════════════════════════════════════════════════
 *  Bu ilovaning eslab qolinadigan yagona elementi.
 *
 *  Buyurtma — estafeta tayoqchasi: mijoz → do'kon → kuryer → yetkazildi.
 *  Har bir bosqichda kutish bor, va kutishning vaqti cheklangan.
 *
 *  Ilgari status matn ("WAITING_FOR_STORE") va countdown ekranning
 *  ikki xil joyida turardi — foydalanuvchi ularni o'qib, boshida
 *  birlashtirishi kerak edi. Bu yerda taymer AYNAN faol bo'lim ostida
 *  turadi, shuning uchun "kimning navbati" va "qancha qoldi" bitta
 *  qarashda o'qiladi.
 * ══════════════════════════════════════════════════════════════════
 */
export function RelayStrip({ status, pickedUpAt, expiresAt, stoppedAt }: RelayStripProps) {
  const cancelled = status === OrderStatus.CANCELLED;
  // Bekor qilingan buyurtma qayerda to'xtaganini bilsak, o'sha yergacha
  // chiziladi; bilmasak — boshidan.
  const active = cancelled ? activeSegment(stoppedAt ?? OrderStatus.WAITING_FOR_STORE, pickedUpAt) : activeSegment(status, pickedUpAt);

  return (
    <div className="qd-relay" aria-label={`Buyurtma bosqichi: ${statusLabel(status, pickedUpAt)}`}>
      {RELAY_LABELS.map((label, i) => {
        const isDone = i < active;
        const isActive = i === active && !cancelled;
        const isStopPoint = cancelled && i === active;

        return (
          <div className="qd-relay__seg" key={label}>
            <span
              className={[
                'qd-relay__track',
                isDone && 'qd-relay__track--done',
                isActive && 'qd-relay__track--active',
                isStopPoint && 'qd-relay__track--stopped',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-hidden
            />
            <span
              className={[
                'qd-relay__label',
                isActive && 'qd-relay__label--active',
                isStopPoint && 'qd-relay__label--stopped',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {label}
            </span>
            {/* Taymer faqat faol bo'lim ostida. */}
            {isActive && expiresAt && <RelayTimer expiresAt={expiresAt} />}
          </div>
        );
      })}
    </div>
  );
}

function RelayTimer({ expiresAt }: { expiresAt: string }) {
  const remaining = useRemainingSeconds(expiresAt);
  if (remaining === null) return null;

  return (
    <span className={['qd-relay__timer', remaining <= 60 && 'qd-relay__timer--urgent'].filter(Boolean).join(' ')}>
      {formatClock(remaining)}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════
// COUNTDOWN
// ═══════════════════════════════════════════════════════════════════

/**
 * Qolgan soniyani sanaydi.
 *
 * Server ham har 30 soniyada `ORDER_TIMER_TICK` yuboradi va u ustidan
 * yozadi — bu yerdagi hisob shunchaki oradagi bo'shliqni to'ldiradi,
 * chunki 30 soniyada bir sakraydigan countdown buzuq ko'rinadi.
 * Haqiqat manbai — har doim server.
 */
export function useRemainingSeconds(expiresAt: string | null | undefined): number | null {
  const compute = () => {
    if (!expiresAt) return null;
    const ms = new Date(expiresAt).getTime() - Date.now();
    return Math.max(0, Math.round(ms / 1000));
  };

  const [seconds, setSeconds] = useState<number | null>(compute);

  useEffect(() => {
    if (!expiresAt) {
      setSeconds(null);
      return;
    }

    setSeconds(compute());
    const id = setInterval(() => setSeconds(compute()), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAt]);

  return seconds;
}

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Do'kon ekranidagi katta taymer — u yerda bu asosiy ma'lumot. */
export function Countdown({
  expiresAt,
  size = 'md',
}: {
  expiresAt: string | null | undefined;
  size?: 'md' | 'lg';
}) {
  const remaining = useRemainingSeconds(expiresAt);
  if (remaining === null) return null;

  const urgent = remaining <= 60;

  return (
    <span
      className={['qd-countdown', size === 'lg' && 'qd-countdown--lg', urgent && 'qd-countdown--urgent']
        .filter(Boolean)
        .join(' ')}
      role="timer"
      aria-live={urgent ? 'polite' : 'off'}
    >
      {formatClock(remaining)}
      <span className="qd-countdown__unit">{remaining === 0 ? 'tugadi' : 'qoldi'}</span>
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════
// MONEY / ORDER CODE
// ═══════════════════════════════════════════════════════════════════

/**
 * Pul summasi.
 *
 * Kiruvchi qiymat — DOIM string (Decimal). `number` ga aylantirilmaydi:
 * JS'ning suzuvchi nuqtasi pul aniqligini buzadi.
 *
 * Guruhlash `@qorgon/shared` dagi `formatMoney` orqali — admin panel
 * ham xuddi shu funksiyani ishlatadi, ya'ni bitta summa ikkala ilovada
 * bir xil ko'rinadi.
 *
 * Standart valyuta "UZS" emas, "so'm": panel va Mini App'da bir xil
 * belgi bo'lishi uchun (ilgari biri "UZS", ikkinchisi "so'm" yozardi).
 */
export function Money({
  amount,
  currency = CURRENCY_LABEL,
  size = 'md',
  signed,
}: {
  amount: string;
  currency?: string;
  size?: 'md' | 'lg';
  /** Tranzaksiya ro'yxatida: kirim yashil, chiqim qizil. */
  signed?: boolean;
}) {
  const negative = amount.trim().startsWith('-');
  // `signed` rejimida ishora alohida chiqariladi, shuning uchun
  // formatlashdan oldin minus olib tashlanadi.
  const grouped = formatMoney(amount.replace('-', ''));

  return (
    <span
      className={[
        'qd-money',
        size === 'lg' && 'qd-money--lg',
        signed && (negative ? 'qd-money--debit' : 'qd-money--credit'),
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {signed && (negative ? '−' : '+')}
      {grouped}
      <span className="qd-money__currency">{currency}</span>
    </span>
  );
}

/** Buyurtma kodi — bu identifikator, matn emas. */
export function OrderCode({ code }: { code: string }) {
  return (
    <span className="qd-code">
      <span aria-hidden>#</span>
      <span className="qd-sr-only">Buyurtma </span>
      {code}
    </span>
  );
}
