import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import {
  Bike,
  Check,
  ChefHat,
  MapPin,
  PackageCheck,
  Send,
  ShoppingBasket,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { OrderStatus } from '@qorgon/types';
import { formatMoney, formatPhone } from '@qorgon/shared';
import { Button, Card, Countdown, OrderCode, StatusBadge } from '@qorgon/design';
import type { RealtimeStatus } from '../hooks/useRealtime';

/** Pul qatori yorlig'i: ikonka matn bilan bir chiziqda tursin. */
export const moneyRowLabel: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

/**
 * Ekranlar orasida takrorlanadigan qismlar.
 *
 * Buyurtma kartasi shu yerda YAGONA nusxada yashaydi: mijoz, do'konchi
 * va kuryer bir xil buyurtmani ko'radi, faqat amallar boshqacha. Uni
 * har bir ekranda qayta yozish — ular sekin-asta bir-biridan
 * uzoqlashishining eng ishonchli yo'li.
 */

/**
 * Mijozga ko'rinadigan do'kon.
 *
 * Server `status=ACTIVE` bo'yicha filtrlaydi (bloklangan do'kon
 * umuman kelmaydi), lekin `isOpen` bo'yicha FILTRLAMAYDI — yopiq
 * do'kon ham ro'yxatda keladi, mijoz uni "yopiq" deb ko'radi, faqat
 * tanlay olmaydi.
 */
export interface StoreTileLike {
  id: string;
  name: string;
  category?: string | null;
  address?: string | null;
  isOpen: boolean;
  imageUrl?: string | null;
}

/** Ekranlar kutadigan buyurtma shakli (API `OrderDto` ning ko'rinish qismi). */
export interface OrderView {
  id: string;
  orderCode: string;
  status: OrderStatus;
  storeName: string;
  storePhone?: string | null;
  courierName?: string | null;
  courierPhone?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  customerNote?: string | null;
  totalAmount: string;
  subtotalAmount?: string;
  deliveryFee?: string;
  expiresAt?: string | null;
  createdAt: string;
  /** Kuryer do'kondan olgan payt. `null` — hali olinmagan (voz kechish mumkin). */
  pickedUpAt?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  /** Oxirgi kuryer qidiruvi hech kim javob bermay tugagan payt. */
  courierSearchFailedAt?: string | null;
  /** Mijoz qoldirgan baho va izoh (`null` — hali baholanmagan). */
  review?: { rating: number; comment?: string | null; createdAt: string } | null;
}

// ═══════════════════════════════════════════════════════════════════
// SARLAVHA
// ═══════════════════════════════════════════════════════════════════

function getInitials(text: string) {
  const clean = text.replace(/Salom,\s*/i, '').trim();
  return clean.charAt(0).toUpperCase() || '?';
}

export function AppTop({
  greeting,
  subtitle,
  action,
}: {
  greeting: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  const initial = getInitials(greeting);
  return (
    <header className="app-top" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
        <div style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          background: 'var(--brand-gradient)',
          color: 'var(--brand-contrast)',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'var(--font-display)',
          fontWeight: 800,
          fontSize: '19px',
          boxShadow: 'var(--shadow-glow)',
          flexShrink: 0,
        }}>
          {initial}
        </div>
        <div>
          <h1 className="app-top__greeting" style={{ margin: 0, fontSize: 'var(--text-display-md)' }}>{greeting}</h1>
          {subtitle && (
            <p className="app-top__sub" style={{ margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 4 }}>
              <MapPin size={13} strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action}
    </header>
  );
}

/**
 * Ish smenasi boshqaruvi — kuryer va do'konchi uchun.
 *
 * Ilgari bu Telegram'ning pastki `MainButton`i edi. Endi sahifa
 * ichida, tepada: pastda faqat navigatsiya (TabBar) qoladi. Amal
 * klaviatura bilan bog'liq emas, shuning uchun MainButton'ning
 * "klaviatura ustida turish" afzalligi bu yerda kerak emas.
 */
export function ShiftControl({
  active,
  loading,
  startLabel,
  stopLabel,
  activeText,
  idleText,
  onToggle,
}: {
  active: boolean;
  loading: boolean;
  startLabel: string;
  stopLabel: string;
  activeText: string;
  idleText: string;
  onToggle: () => void;
}) {
  return (
    <Card attention={active}>
      <div className="qd-spread">
        <div className="qd-inline" style={{ gap: 'var(--sp-3)' }}>
          <span
            aria-hidden
            style={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              flexShrink: 0,
              background: active ? 'var(--done)' : 'var(--ink-muted)',
              boxShadow: active ? '0 0 0 4px rgba(16, 185, 129, 0.2)' : 'none',
              animation: active ? 'qd-pulse-live 2s infinite ease-in-out' : 'none',
            }}
          />
          <div className="qd-stack">
            <span style={{ fontWeight: 600 }}>
              {active ? 'Ish rejimida' : 'Ish to\'xtatilgan'}
            </span>
            <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
              {active ? activeText : idleText}
            </span>
          </div>
        </div>
        <Button
          variant={active ? 'secondary' : 'primary'}
          size="sm"
          loading={loading}
          onClick={onToggle}
        >
          {active ? stopLabel : startLabel}
        </Button>
      </div>
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════════
// ULANISH HOLATI
// ═══════════════════════════════════════════════════════════════════

/**
 * Real-time ulanish uzilganda ogohlantiradi.
 *
 * Ulangan holatda HECH NARSA ko'rsatilmaydi. "Hammasi joyida" ni
 * e'lon qilish — bu shovqin; foydalanuvchi faqat nimadir noto'g'ri
 * ketganda xabardor bo'lishi kerak, chunki aynan o'shanda u ekranga
 * ishonmay qo'yadi.
 */
export function ConnectionStrip({ status }: { status: RealtimeStatus }) {
  if (status === 'connected' || status === 'connecting') return null;

  if (status === 'unauthorized') {
    return (
      <div className="conn-strip conn-strip--lost" role="status">
        Sessiya tugadi. Ilovani qayta oching.
      </div>
    );
  }

  return (
    <div className="conn-strip conn-strip--lost" role="status">
      Ulanish uzildi. Qayta ulanmoqda...
    </div>
  );
}

/**
 * Bitta amal (masalan "Ishni boshlash") muvaffaqiyatsiz bo'lganda.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega ALOHIDA komponent, ekranni almashtiruvchi ErrorState emas
 *
 *  Ilgari amal xatosi ham, boshlang'ich ma'lumot yuklanmagani ham
 *  BITTA `error` o'zgaruvchiga tushar va ekran "Ishni boshlash"
 *  bosilganda ham to'liq ErrorState'ga almashib qolardi — hatto
 *  sabab (masalan "balans yetarli emas") ko'rsatilmasdi, faqat
 *  umumiy "Ma'lumotni yuklab bo'lmadi" chiqardi. Foydalanuvchi nima
 *  bo'lganini bilmasdi va ekran "buzilgandek" ko'rinardi.
 *
 *  Endi amal xatosi shu kichik banner bilan, HAQIQIY server xabari
 *  bilan ko'rsatiladi — qolgan ekran ishlayveradi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function ActionErrorBanner({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  if (!message) return null;

  return (
    <div
      className="conn-strip conn-strip--lost"
      role="alert"
      style={{ justifyContent: 'space-between', gap: 'var(--sp-3)' }}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Yopish"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          /* 44px — barmoq uchun minimal maydon (WCAG 2.5.5). */
          width: 44,
          height: 44,
          margin: '-10px -10px -10px 0',
          background: 'none',
          border: 'none',
          color: 'inherit',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <X size={18} strokeWidth={2.5} aria-hidden />
      </button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// TELEFON
// ═══════════════════════════════════════════════════════════════════

/**
 * Telefon raqami — bosilsa qo'ng'iroq, uzoq bosilsa/tanlansa nusxa
 * olinadi.
 *
 * "Qo'ng'iroq qilish" degan qo'shimcha yozuv ATAYLAB yo'q: raqamning
 * o'zi (`tel:` havola ko'k rangda) allaqachon nima ekanini
 * ko'rsatadi, ortiqcha so'z faqat kartani band qiladi.
 */
export function PhoneLink({ phone }: { phone: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async (e: MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API ruxsatsiz bo'lishi mumkin (masalan eski WebView) —
      // qo'ng'iroq havolasi baribir ishlayveradi, shuning uchun
      // xatoni jimgina yutamiz.
    }
  };

  return (
    <span className="phone-link" onClick={(e) => e.stopPropagation()}>
      <a href={`tel:${phone}`} className="phone-link__number" data-selectable>
        <Glyph.Phone />
        {formatPhone(phone)}
      </a>
      <button
        type="button"
        className="phone-link__copy"
        onClick={copy}
        aria-label={copied ? 'Nusxalandi' : 'Nusxalash'}
      >
        {copied ? <Glyph.Check /> : <Glyph.Copy />}
      </button>
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════
// BUYURTMA KARTASI
// ═══════════════════════════════════════════════════════════════════

export function OrderLiveTracker({
  status,
  pickedUpAt,
  expiresAt,
}: {
  status: OrderStatus;
  pickedUpAt?: string | null;
  expiresAt?: string | null;
}) {
  /**
   * Bosqich ikonkalari — SVG, emoji EMAS.
   *
   * Emoji har platformada boshqacha chiziladi (Android, iOS va Telegram
   * Desktop uchtasida uch xil), `currentColor` ga bo'ysunmaydi va
   * o'lchamini token bilan boshqarib bo'lmaydi. Buyurtma bosqichi —
   * mijoz eng ko'p qaraydigan element, shuning uchun u har joyda bir xil
   * ko'rinishi kerak.
   */
  const steps = [
    { key: 'WAITING_FOR_STORE', title: 'Yuborildi', Icon: Send },
    { key: 'STORE_ACCEPTED', title: 'Tayyorlanmoqda', Icon: ChefHat },
    { key: 'COURIER_ASSIGNED', title: 'Kuryerda', Icon: Bike },
    { key: 'IN_PROGRESS', title: 'Yo\'lda', Icon: Truck },
    { key: 'COMPLETED', title: 'Yetkazildi', Icon: PackageCheck },
  ];

  const getStepIndex = (s: OrderStatus, pAt?: string | null) => {
    switch (s) {
      case OrderStatus.NEW:
      case OrderStatus.WAITING_FOR_STORE:
        return 0;
      case OrderStatus.STORE_ACCEPTED:
        return 1;
      // Kuryer qidiruv/tayinlash — bitta "Kuryerda" bosqichi. Avtomatik
      // qidiruvda buyurtma COURIER_SEARCHING → IN_PROGRESS ga o'tadi va
      // COURIER_ASSIGNED umuman bo'lmaydi; shu sabab ikkalasi ham shu
      // qadamga bog'lanadi — aks holda "Kuryerda" o'tkazib yuborilardi.
      case OrderStatus.COURIER_SEARCHING:
      case OrderStatus.COURIER_ASSIGNED:
        return 2;
      case OrderStatus.IN_PROGRESS:
        return pAt ? 3 : 2;
      case OrderStatus.COMPLETED:
        return 4;
      default:
        return 0;
    }
  };

  const currentIdx = getStepIndex(status, pickedUpAt);

  return (
    <div style={{ padding: '8px 0', marginTop: '6px', marginBottom: '8px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: '12px',
            left: '12%',
            right: '12%',
            height: '3px',
            background: 'var(--border)',
            zIndex: 0,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '12px',
            left: '12%',
            width: `${Math.min(76, (currentIdx / 4) * 76)}%`,
            height: '3px',
            background: 'var(--brand)',
            transition: 'width 0.4s ease',
            zIndex: 0,
          }}
        />

        {steps.map((step, idx) => {
          const isPassed = currentIdx > idx;
          const isCurrent = currentIdx === idx;
          const StepIcon = step.Icon;

          return (
            <div
              key={step.key}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                zIndex: 1,
                position: 'relative',
              }}
            >
              <div
                style={{
                  width: isCurrent ? 26 : 22,
                  height: isCurrent ? 26 : 22,
                  borderRadius: '50%',
                  /* Ichida oq ikonka turadi — `--brand-solid`. */
                  background: isCurrent || isPassed
                    ? 'var(--brand-solid)'
                    : 'var(--surface-raised)',
                  border: isCurrent
                    ? '2px solid var(--surface)'
                    : isPassed
                    ? '2px solid var(--brand-solid)'
                    : '2px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: isCurrent || isPassed ? 'var(--brand-contrast)' : 'var(--ink-muted)',
                  transition: 'all 0.3s ease',
                }}
              >
                {isPassed ? (
                  <Check size={isCurrent ? 14 : 12} strokeWidth={3} aria-hidden />
                ) : (
                  <StepIcon size={isCurrent ? 14 : 12} strokeWidth={2.5} aria-hidden />
                )}
              </div>
              <span
                style={{
                  /* 10px edi — bosqich nomi, o'qilishi shart. */
                  fontSize: '11px',
                  fontWeight: isCurrent ? 700 : 500,
                  color: isCurrent ? 'var(--brand)' : isPassed ? 'var(--ink)' : 'var(--ink-muted)',
                }}
              >
                {step.title}
              </span>
            </div>
          );
        })}
      </div>

      {expiresAt && (
        <div style={{ textAlign: 'center', marginTop: 8 }}>
          <Countdown expiresAt={expiresAt} size="md" />
        </div>
      )}
    </div>
  );
}

export function OrderCard({
  order,
  attention,
  onOpen,
  showStorePhone = false,
  children,
}: {
  order: OrderView;
  attention?: boolean;
  onOpen?: () => void;
  showStorePhone?: boolean;
  children?: ReactNode;
}) {
  const isActive =
    order.status !== OrderStatus.COMPLETED && order.status !== OrderStatus.CANCELLED;

  return (
    <Card attention={attention}>
      <div className="qd-spread" style={{ marginBottom: 'var(--sp-3)' }}>
        <button
          type="button"
          onClick={onOpen}
          disabled={!onOpen}
          style={{
            background: 'none',
            border: 'none',
            padding: 0,
            cursor: onOpen ? 'pointer' : 'default',
          }}
        >
          <OrderCode code={order.orderCode} />
        </button>
        <StatusBadge status={order.status} pickedUpAt={order.pickedUpAt} />
      </div>

      {isActive && <OrderLiveTracker status={order.status} pickedUpAt={order.pickedUpAt} expiresAt={order.expiresAt} />}

      <div className="qd-stack" style={{ marginTop: 'var(--sp-3)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <strong style={{ fontSize: '16px', color: 'var(--ink)' }}>{order.storeName}</strong>
          {showStorePhone && order.storePhone && (
            <span onClick={(e) => e.stopPropagation()}>
              <PhoneLink phone={order.storePhone} />
            </span>
          )}
        </div>

        {order.customerNote && (
          <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
            {order.customerNote}
          </p>
        )}

        {Number(order.totalAmount || order.subtotalAmount) > 0 && (
          <div
            style={{
              marginTop: 'var(--sp-2)',
              padding: 'var(--sp-2) var(--sp-3)',
              background: 'var(--surface-sunken)',
              borderRadius: 'var(--radius-sm)',
              fontSize: 'var(--text-label)',
            }}
          >
            <div className="qd-spread" style={{ marginBottom: 2 }}>
              <span style={moneyRowLabel}>
                <ShoppingBasket size={14} strokeWidth={2} aria-hidden />
                Mahsulotlar:
              </span>
              <span>{formatMoney(order.subtotalAmount)} so'm</span>
            </div>
            <div className="qd-spread" style={{ marginBottom: 2 }}>
              <span style={moneyRowLabel}>
                <Bike size={14} strokeWidth={2} aria-hidden />
                Dastavka haqqi:
              </span>
              <span>{formatMoney(order.deliveryFee)} so'm</span>
            </div>
            <div
              className="qd-spread"
              style={{
                paddingTop: 4,
                marginTop: 4,
                borderTop: '1px solid var(--border)',
                fontWeight: 700,
                color: 'var(--brand)',
              }}
            >
              <span style={moneyRowLabel}>
                <Wallet size={14} strokeWidth={2} aria-hidden />
                Jami to'lov:
              </span>
              <span>{formatMoney(order.totalAmount)} so'm</span>
            </div>
          </div>
        )}

        {order.status === OrderStatus.CANCELLED && order.cancelReason && (
          <p style={{ fontSize: 'var(--text-label)', color: 'var(--stop)', margin: '4px 0 0' }}>
            <strong>Bekor qilish sababi:</strong> {order.cancelReason}
          </p>
        )}
      </div>

      {children && (
        <div
          className="qd-inline"
          style={{
            marginTop: 'var(--sp-4)',
            paddingTop: 'var(--sp-3)',
            borderTop: '1px solid var(--border)',
          }}
        >
          {children}
        </div>
      )}
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════════
// IKONKALAR
// ═══════════════════════════════════════════════════════════════════

/**
 * Bo'sh holatlar uchun ikonkalar.
 *
 * Emoji ishlatilmaydi: u har platformada boshqacha chiziladi va
 * professional interfeysda o'rinsiz o'qiladi. Bular joriy matn rangini
 * meros qilib oladi, ya'ni tungi rejimda ham to'g'ri ko'rinadi.
 */
export const Glyph = {
  Inbox: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12h5l2 3h4l2-3h5" />
      <path d="M4 6h16l1 6v6H3v-6z" />
    </svg>
  ),
  Store: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9V5h16v4a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-4 0z" />
      <path d="M5 12v7h14v-7" />
    </svg>
  ),
  Wallet: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M16 12h3" />
    </svg>
  ),
  Clock: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  ),
  Key: () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l7-7 3 3-2 2-2-2-2 2" />
    </svg>
  ),
  Phone: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" />
    </svg>
  ),
  Chevron: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6l6 6-6 6" />
    </svg>
  ),
  Copy: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15V5a2 2 0 0 1 2-2h10" />
    </svg>
  ),
  Check: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12l5 5L20 6" />
    </svg>
  ),
  Edit: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  ),
};
