import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from 'react';
import { useEffect, useId, useRef } from 'react';

/**
 * Primitive komponentlar.
 *
 * Qoida: ekran fayllarida `style={{...}}` yozilmaydi. Nimadir yetishmasa,
 * primitive'ga variant qo'shiladi. Aks holda bir necha oydan keyin har
 * bir ekranda o'z "deyarli bir xil" tugmasi paydo bo'ladi.
 */

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

// ═══════════════════════════════════════════════════════════════════
// BUTTON
// ═══════════════════════════════════════════════════════════════════

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block,
  loading,
  icon,
  children,
  className,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        'qd-btn',
        `qd-btn--${variant}`,
        size === 'sm' && 'qd-btn--sm',
        block && 'qd-btn--block',
        className,
      )}
      // Yuklanayotgan tugma bosilmasin — ikki marta jo'natishning
      // eng keng tarqalgan sababi shu.
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <span className="qd-btn__spinner" aria-hidden /> : icon}
      {children}
    </button>
  );
}

// ═══════════════════════════════════════════════════════════════════
// CARD
// ═══════════════════════════════════════════════════════════════════

export interface CardProps {
  children: ReactNode;
  /** Diqqat talab qiladi (javob kutilmoqda) — chap chekkada chiziq. */
  attention?: boolean;
  onClick?: () => void;
  className?: string;
}

export function Card({ children, attention, onClick, className }: CardProps) {
  const classes = cx(
    'qd-card',
    attention && 'qd-card--attention',
    onClick && 'qd-card--interactive',
    className,
  );

  // Bosiladigan karta — haqiqiy `<button>`. `<div onClick>` klaviatura
  // bilan ochilmaydi va skrin-riderga tugma sifatida ko'rinmaydi.
  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        {children}
      </button>
    );
  }

  return <div className={classes}>{children}</div>;
}

// ═══════════════════════════════════════════════════════════════════
// BADGE
// ═══════════════════════════════════════════════════════════════════

export type BadgeTone = 'wait' | 'go' | 'done' | 'stop' | 'idle';

export function Badge({
  tone = 'idle',
  dot,
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={cx('qd-badge', `qd-badge--${tone}`)}>
      {dot && <span className="qd-badge__dot" aria-hidden />}
      {children}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════════════
// FIELD
// ═══════════════════════════════════════════════════════════════════

interface FieldBase {
  label: string;
  hint?: string;
  error?: string | null;
}

export function Field({
  label,
  hint,
  error,
  multiline,
  type,
  inputMode,
  onFocus,
  ...rest
}: FieldBase &
  InputHTMLAttributes<HTMLInputElement> &
  TextareaHTMLAttributes<HTMLTextAreaElement> & { multiline?: boolean }) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;

  const computedInputMode =
    inputMode ??
    (type === 'number'
      ? 'numeric'
      : type === 'tel'
      ? 'tel'
      : multiline
      ? 'text'
      : undefined);

  const handleFocus = (e: any) => {
    try {
      e.target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    } catch (_) {}
    if (onFocus) onFocus(e);
  };

  return (
    <div className={cx('qd-field', error && 'qd-field--invalid')}>
      <label className="qd-field__label" htmlFor={id}>
        {label}
      </label>

      {multiline ? (
        <textarea
          id={id}
          className="qd-field__input"
          aria-invalid={!!error}
          aria-describedby={describedBy}
          inputMode={computedInputMode as any}
          onFocus={handleFocus}
          {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)}
        />
      ) : (
        <input
          id={id}
          type={type}
          inputMode={computedInputMode as any}
          className="qd-field__input"
          aria-invalid={!!error}
          aria-describedby={describedBy}
          onFocus={handleFocus}
          {...(rest as InputHTMLAttributes<HTMLInputElement>)}
        />
      )}

      {error ? (
        <span className="qd-field__error" id={`${id}-err`} role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="qd-field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// SHEET
// ═══════════════════════════════════════════════════════════════════

export interface SheetProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Pastdan chiquvchi panel.
 *
 * Mobil'da markaziy modaldan afzal: barmoq ekranning pastki qismida
 * turadi, va panel klaviatura ochilganda uning ustida qoladi.
 */
export function Sheet({ open, title, description, onClose, children, footer }: SheetProps) {
  const titleId = useId();
  const scrimRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);

    // Panel ochiq turganda orqa fon scroll bo'lmasin.
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="qd-sheet__scrim"
      ref={scrimRef}
      onClick={(e) => {
        // Faqat fonning o'ziga bosilganda yopiladi, panel ichiga emas.
        if (e.target === scrimRef.current) onClose();
      }}
    >
      <div className="qd-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="qd-sheet__grip" aria-hidden />
        <div className="qd-sheet__header">
          <h2 className="qd-sheet__title" id={titleId}>
            {title}
          </h2>
          {description && <p className="qd-sheet__desc">{description}</p>}
        </div>
        <div className="qd-sheet__body">{children}</div>
        {footer && <div className="qd-sheet__footer">{footer}</div>}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// SEGMENTED CONTROL
// ═══════════════════════════════════════════════════════════════════

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="qd-segmented" role="tablist" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          className={cx(
            'qd-segmented__item',
            opt.value === value && 'qd-segmented__item--active',
          )}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// LAYOUT
// ═══════════════════════════════════════════════════════════════════

export function Screen({ children }: { children: ReactNode }) {
  return <div className="qd-screen">{children}</div>;
}

export function Section({
  title,
  count,
  action,
  children,
}: {
  title?: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="qd-section">
      {(title || action) && (
        <div className="qd-section__head">
          {title && (
            <h2 className="qd-section__title">
              {title}
              {count !== undefined && ` (${count})`}
            </h2>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="qd-row">
      <span className="qd-muted">{label}</span>
      <span>{children}</span>
    </div>
  );
}
