import type { ReactNode } from 'react';
import { Modal as AntModal, Card } from 'antd';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  onSubmit?: (e: React.FormEvent) => void;
}

/**
 * Ant Design Modal o'ramasi.
 *
 * Loyihadagi barcha form modallarini to'liq Ant Design uslubiga o'tkazadi.
 */
export function Modal({ title, onClose, children, onSubmit }: ModalProps) {
  return (
    <AntModal
      title={<span style={{ fontSize: 16, fontWeight: 600 }}>{title}</span>}
      open={true}
      onCancel={onClose}
      footer={null}
      destroyOnClose
      width={400}
      // `width` qat'iy 400px beradi — tor ekranda modal ko'rinish
      // maydonidan chiqib ketadi. `maxWidth` uni har qanday holatda
      // ekran ichida ushlab turadi (media query'ga bog'liq emas).
      style={{ maxWidth: 'calc(100vw - 24px)' }}
    >
      <div style={{ paddingTop: 12 }}>
        {onSubmit ? (
          <form onSubmit={onSubmit}>
            {children}
          </form>
        ) : (
          <div>
            {children}
          </div>
        )}
      </div>
    </AntModal>
  );
}

/** Modal ichidagi maydon */
export function Field({
  label,
  children,
  last = false,
}: {
  label: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <div style={{ marginBottom: last ? 20 : 12 }}>
      <label
        style={{
          display: 'block',
          fontSize: 13,
          color: 'var(--ink-muted)',
          marginBottom: 6,
          fontWeight: 500
        }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}

/** Bo'sh holat kartasi */
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <Card
      style={{
        textAlign: 'center',
        color: 'var(--ink-muted)',
        padding: '24px 0',
        background: 'var(--surface)',
        border: '1px solid var(--border)'
      }}
    >
      {children}
    </Card>
  );
}

/** Statistika kartasi */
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
  span?: 1 | 2;
  small?: boolean;
}) {
  return (
    <Card
      size="small"
      style={{
        gridColumn: span === 2 ? 'span 2' : undefined,
        background: 'var(--surface)',
        border: '1px solid var(--border)'
      }}
      styles={{ body: { padding: 12 } }}
    >
      {/* 11px edi — karta yorlig'i, ya'ni raqam nimani anglatishini
          aytadigan yagona matn. 12px minimal o'qilishli o'lcham. */}
      <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4, letterSpacing: '0.04em' }}>
        {label}
      </div>
      <div
        style={{
          fontSize: small ? 16 : 20,
          fontWeight: 700,
          fontFamily: 'var(--font-display)',
          color: color || 'var(--ink)'
        }}
      >
        {value}
      </div>
    </Card>
  );
}

/**
 * Statistika to'ri.
 *
 * `auto-fit` + `minmax` — media query'siz moslashuvchan to'r: kartalar
 * 150px dan tor bo'lmaydi va joy yetgancha ustun hosil qilinadi. Ilgari
 * bu qat'iy `1fr 1fr` edi, ya'ni keng monitorda ham ikkita cho'zilgan
 * karta, telefonda esa ikkita siqilgan karta chiqardi.
 */
export function StatGrid({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
        gap: 12,
        marginBottom: 16,
      }}
    >
      {children}
    </div>
  );
}
