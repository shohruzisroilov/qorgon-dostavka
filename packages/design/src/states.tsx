import type { ReactNode } from 'react';
import { Button } from './primitives';

/**
 * Yuklanish, bo'shlik va xato holatlari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu uchtasi "keyin qo'shamiz" deb qoldiriladigan narsa emas.
 *
 *  Foydalanuvchi ilovani aynan shu paytlarda tashlab ketadi: sekin
 *  internetda kutayotganda, birinchi marta ochib bo'sh ekran ko'rganda,
 *  va nimadir ishlamaganda. Uchalasi ham dizaynning to'liq qismi.
 * ══════════════════════════════════════════════════════════════════════
 */

// ═══════════════════════════════════════════════════════════════════
// SKELETON
// ═══════════════════════════════════════════════════════════════════

export function Skeleton({
  width = '100%',
  height = 14,
  radius,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
}) {
  return (
    <span
      className="qd-skeleton"
      style={{
        display: 'block',
        width,
        height,
        borderRadius: radius,
      }}
      aria-hidden
    />
  );
}

/**
 * Buyurtma kartasining skeleti.
 *
 * Bu ataylab haqiqiy kartaning AYNAN o'lchamida: estafeta chizig'i,
 * kod qatori, ikki qator matn. Umumiy kulrang to'rtburchak "yuklanmoqda"
 * deydi; shaklga mos skelet esa "bu yerda buyurtma kartasi bo'ladi"
 * deydi va kontent kelganda sahifa sakramaydi.
 */
export function OrderCardSkeleton() {
  return (
    <div className="qd-card">
      <div className="qd-spread" style={{ marginBottom: 12 }}>
        <Skeleton width={84} height={18} />
        <Skeleton width={68} height={20} radius={999} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginBottom: 12 }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={3} radius={999} />
        ))}
      </div>
      <Skeleton width="62%" height={14} />
      <div style={{ height: 6 }} />
      <Skeleton width="86%" height={14} />
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="qd-stack" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="qd-spread" style={{ padding: '12px 0' }}>
          <div style={{ flex: 1 }}>
            <Skeleton width="45%" height={14} />
            <div style={{ height: 6 }} />
            <Skeleton width="30%" height={12} />
          </div>
          <Skeleton width={70} height={16} />
        </div>
      ))}
    </div>
  );
}

/** Yuklanayotganini skrin-riderga aytadi — skeletonlar `aria-hidden`. */
export function LoadingAnnouncer({ label = 'Yuklanmoqda' }: { label?: string }) {
  return (
    <span className="qd-sr-only" role="status" aria-live="polite">
      {label}
    </span>
  );
}

/** Aylanuvchi spinner — sof vizual (skrin-rider uchun `LoadingState` ishlating). */
export function Spinner({ size = 24 }: { size?: number }) {
  return (
    <span
      className="qd-spinner"
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}

/**
 * Markazlangan spinner + matn.
 *
 * Skeleton'ga alternativa: kontent tuzilishi oldindan ma'lum bo'lmaganda
 * yoki sodda "yuklanmoqda" holati kerak bo'lganda. `role="status"` bilan
 * skrin-riderga ham e'lon qilinadi.
 */
export function LoadingState({ label = 'Yuklanmoqda…' }: { label?: string }) {
  return (
    <div className="qd-loading-state" role="status" aria-live="polite">
      <Spinner size={28} />
      <span className="qd-loading-state__label">{label}</span>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// EMPTY
// ═══════════════════════════════════════════════════════════════════

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  /** Nima qilish kerakligini aytadi — holatni takrorlamaydi. */
  description?: string;
  action?: { label: string; onClick: () => void };
}

/**
 * Bo'sh ekran — bu taklif, xabar emas.
 *
 * "Ma'lumot yo'q" taqiqlangan: u foydalanuvchiga nima qilishni
 * aytmaydi. Har bir bo'sh holat keyingi qadamni ko'rsatishi kerak.
 */
export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="qd-state">
      {icon && <div className="qd-state__icon">{icon}</div>}
      <p className="qd-state__title">{title}</p>
      {description && <p className="qd-state__desc">{description}</p>}
      {action && (
        <div className="qd-state__action">
          <Button variant="primary" onClick={action.onClick}>
            {action.label}
          </Button>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// ERROR
// ═══════════════════════════════════════════════════════════════════

export interface ErrorStateProps {
  /** Nima bo'lgani. Kechirim so'ralmaydi, noaniq bo'lmaydi. */
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = 'Ma\'lumotni yuklab bo\'lmadi',
  description = 'Internetga ulanishni tekshiring va qayta urinib ko\'ring.',
  onRetry,
  retryLabel = 'Qayta urinish',
}: ErrorStateProps) {
  return (
    <div className="qd-state" role="alert">
      <div className="qd-state__icon qd-state__icon--error" aria-hidden>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 8v5" />
          <path d="M12 17h.01" />
          <circle cx="12" cy="12" r="9" />
        </svg>
      </div>
      <p className="qd-state__title">{title}</p>
      <p className="qd-state__desc">{description}</p>
      {onRetry && (
        <div className="qd-state__action">
          <Button variant="secondary" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Sahifa ichidagi xato (kontent yo'qolmaydi).
 *
 * To'liq ekran `ErrorState` dan farqi: bu allaqachon ko'rsatilgan
 * ma'lumot ustiga qo'yiladi. Masalan tarixning keyingi sahifasi
 * yuklanmasa, mavjud 20 ta buyurtmani o'chirib tashlash noto'g'ri.
 */
export function InlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="qd-card"
      style={{ borderColor: 'var(--stop)', background: 'var(--stop-bg)' }}
    >
      <div className="qd-spread">
        <span style={{ color: 'var(--stop)', fontSize: 'var(--text-label)', fontWeight: 500 }}>
          {message}
        </span>
        {onRetry && (
          <Button variant="ghost" size="sm" onClick={onRetry}>
            Qayta urinish
          </Button>
        )}
      </div>
    </div>
  );
}
