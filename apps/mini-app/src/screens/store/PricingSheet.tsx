import { useState } from 'react';
import { Button, Field, Money, Sheet } from '@qorgon/design';
import { formatMoneyInput, onlyDigits } from '@qorgon/shared';
import type { OrderView } from '../shared';

/**
 * Katalog yo'q — narx aynan shu yerda paydo bo'ladi.
 *
 * Shu sababli jami summa jonli hisoblanib ko'rsatiladi: do'konchi
 * nolni ortiqcha yozib yuborganini tasdiqlashdan OLDIN ko'rishi kerak.
 */
export function PricingSheet({
  order,
  loading,
  onClose,
  onSubmit,
}: {
  order: OrderView | null;
  loading: boolean;
  onClose: () => void;
  onSubmit: (subtotal: string, deliveryFee: string) => void;
}) {
  // Holatda FAQAT raqamlar saqlanadi (`"12000"`), ekranda esa guruhlab
  // ko'rsatiladi (`"12 000"`). Serverga ham xom raqam ketadi.
  const [subtotal, setSubtotal] = useState('');
  const [fee, setFee] = useState('5000');
  const [error, setError] = useState<string | null>(null);

  const total = (Number(subtotal || 0) + Number(fee || 0)).toString();

  const submit = () => {
    if (!subtotal || Number(subtotal) <= 0) {
      setError('Mahsulot summasini kiriting');
      return;
    }
    setError(null);
    onSubmit(subtotal, fee || '0');
    setSubtotal('');
    setFee('5000');
  };

  return (
    <Sheet
      open={!!order}
      title="Buyurtma summasi"
      description={order ? `Buyurtma #${order.orderCode}` : undefined}
      onClose={onClose}
      footer={
        <>
          <Button block onClick={onClose}>
            Bekor qilish
          </Button>
          <Button variant="primary" block loading={loading} onClick={submit}>
            Qabul qilish
          </Button>
        </>
      }
    >
      {order?.customerNote && (
        <p
          style={{
            padding: 'var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--text-label)',
            marginBottom: 'var(--sp-4)',
          }}
        >
          {order.customerNote}
        </p>
      )}

      {/*
        `type="number"` ATAYLAB ishlatilmaydi: u probel bilan
        guruhlashga yo'l qo'ymaydi. `inputMode="numeric"` telefonda
        baribir raqamli klaviatura ochadi.
      */}
      <Field
        label="Mahsulotlar summasi"
        type="text"
        inputMode="numeric"
        placeholder="0"
        value={formatMoneyInput(subtotal)}
        error={error}
        onChange={(e) => setSubtotal(onlyDigits(e.currentTarget.value))}
      />

      <Field
        label="Yetkazish narxi"
        type="text"
        inputMode="numeric"
        value={formatMoneyInput(fee)}
        onChange={(e) => setFee(onlyDigits(e.currentTarget.value))}
      />

      <div className="qd-spread" style={{ paddingTop: 'var(--sp-2)' }}>
        <span className="qd-label">Jami</span>
        <Money amount={total} size="lg" />
      </div>
    </Sheet>
  );
}

