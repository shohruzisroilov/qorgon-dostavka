import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from '../shared';

export function ConfirmSheet({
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
  const [subtotal, setSubtotal] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('8000');
  const [error, setError] = useState<string | null>(null);

  const subNum = Number(subtotal.replace(/\D/g, '')) || 0;
  const feeNum = Number(deliveryFee.replace(/\D/g, '')) || 0;
  const totalNum = subNum + feeNum;

  const close = () => {
    setSubtotal('');
    setDeliveryFee('8000');
    setError(null);
    onClose();
  };

  return (
    <Sheet
      open={!!order}
      title="Buyurtma summasini kiritish"
      description="Mahsulot summasi va kuryer haqqini kiriting."
      onClose={close}
      footer={
        <>
          <Button block onClick={close}>
            Orqaga
          </Button>
          <Button
            variant="primary"
            block
            loading={loading}
            onClick={() => {
              if (subNum <= 0) {
                setError('Mahsulot summasi kiritilishi shart (masalan: 60000)');
                return;
              }
              setError(null);
              onSubmit(subNum.toString(), feeNum.toString());
              close();
            }}
          >
            Tasdiqlash va qabul qilish
          </Button>
        </>
      }
    >
      <div className="qd-stack" style={{ gap: 'var(--sp-3)', marginBottom: 'var(--sp-4)' }}>
        <Field
          label="Mahsulotlar summasi (so'mda)"
          type="number"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Masalan: 60000"
          value={subtotal}
          error={error}
          onChange={(e) => setSubtotal(e.target.value)}
        />

        <Field
          label="Dastavka / Kuryer haqqi (so'mda)"
          type="number"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="Masalan: 8000"
          value={deliveryFee}
          onChange={(e) => setDeliveryFee(e.target.value)}
        />

        <div
          style={{
            padding: 'var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--text-label)',
          }}
        >
          <div className="qd-spread" style={{ marginBottom: 4 }}>
            <span>Mahsulotlar:</span>
            <strong>{subNum.toLocaleString('uz-UZ')} so'm</strong>
          </div>
          <div className="qd-spread" style={{ marginBottom: 4 }}>
            <span>Dastavka haqqi:</span>
            <strong>{feeNum.toLocaleString('uz-UZ')} so'm</strong>
          </div>
          <div
            className="qd-spread"
            style={{
              paddingTop: 6,
              marginTop: 6,
              borderTop: '1px solid var(--border)',
              fontWeight: 700,
              fontSize: '15px',
              color: 'var(--brand)',
            }}
          >
            <span>Jami to'lov:</span>
            <span>{totalNum.toLocaleString('uz-UZ')} so'm</span>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
