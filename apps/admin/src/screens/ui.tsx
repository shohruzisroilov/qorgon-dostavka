import type { ReactNode } from 'react';
import { IconClose } from './icons';

/**
 * Admin panelning takrorlanuvchi UI bo'laklari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu fayl bor
 *
 *  Modal fon qatlami (`position: fixed`, qora fon, markazlash) ilgari
 *  OLTI joyda so'zma-so'z takrorlangan edi. Birini o'zgartirsangiz —
 *  masalan `zIndex` ni — qolgan beshtasi eskicha qolardi va oynalar
 *  bir-birining ustiga noto'g'ri tushardi.
 *
 *  Bir xil ko'rinadigan narsa bir xil manbadan kelishi kerak.
 * ══════════════════════════════════════════════════════════════════════
 */

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(0,0,0,0.7)',
  zIndex: 1000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '16px',
};

const panelStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '400px',
  marginBottom: 0,
};

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * Forma modallari uchun. Berilsa qobiq `<form>` bo'ladi va yopish
   * tugmasi `type="button"` oladi — aks holda u formani yuborib
   * yuborardi.
   */
  onSubmit?: (e: React.FormEvent) => void;
}

export function Modal({ title, onClose, children, onSubmit }: ModalProps) {
  const header = (
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
      <h3 style={{ fontSize: '18px' }}>{title}</h3>
      <button
        type="button"
        onClick={onClose}
        style={{ background: 'transparent', color: 'var(--text-secondary)' }}
      >
        <IconClose />
      </button>
    </div>
  );

  return (
    <div style={overlayStyle}>
      {onSubmit ? (
        <form onSubmit={onSubmit} className="card-glass fade-in" style={panelStyle}>
          {header}
          {children}
        </form>
      ) : (
        <div className="card-glass fade-in" style={panelStyle}>
          {header}
          {children}
        </div>
      )}
    </div>
  );
}

/** Modal ichidagi bitta maydon — label va input bir xil oraliqda tursin. */
export function Field({
  label,
  children,
  last = false,
}: {
  label: string;
  children: ReactNode;
  /** Oxirgi maydon tugmadan oldin kengroq bo'shliq oladi. */
  last?: boolean;
}) {
  return (
    <div style={{ marginBottom: last ? '20px' : '12px' }}>
      <label className="input-label">{label}</label>
      {children}
    </div>
  );
}

/** Ro'yxat bo'sh bo'lganda — oq joy o'rniga tushuntirish. */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div
      className="card-glass"
      style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '30px' }}
    >
      {children}
    </div>
  );
}


/** Statistika katakchasi. */
export function StatCard({
  label,
  value,
  color,
  span = 1,
  small = false,
}: {
  label: string;
  value: ReactNode;
  color?: string;
  /** 2 — ikki ustunni egallaydi. */
  span?: 1 | 2;
  /** Pul summalari uzun bo'lgani uchun kichikroq shrift oladi. */
  small?: boolean;
}) {
  return (
    <div
      className="card-glass"
      style={{ margin: 0, padding: '12px', gridColumn: span === 2 ? 'span 2' : undefined }}
    >
      <p style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>{label}</p>
      <h3 style={{ fontSize: small ? '16px' : '20px', fontWeight: '800', color }}>{value}</h3>
    </div>
  );
}

/** Ikki ustunli katakcha to'ri — statistika bloklari uchun. */
export function StatGrid({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '10px',
        marginBottom: '20px',
      }}
    >
      {children}
    </div>
  );
}



