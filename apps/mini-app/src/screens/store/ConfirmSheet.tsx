import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import { formatMoney, formatMoneyInput } from '@qorgon/shared';
import type { OrderView } from '../shared';

/**
 * Mahsulot summasini kiritish va kuryer chaqirish.
 *
 * Do'kon buyurtmani ALLAQACHON qabul qilgan (taymer to'xtagan). Bu yerda
 * faqat mahsulot summasi kiritiladi — mijoz bilan telefonda kelishilgach.
 * Kuryer xizmat haqini do'kon EMAS, SUPER_ADMIN sozlamada belgilaydi,
 * shuning uchun bu yerda u so'ralmaydi va avtomatik qo'shiladi.
 */
export function ConfirmSheet({
  order,
  mode = 'confirm',
  loading,
  onClose,
  onSubmit,
}: {
  order: OrderView | null;
  mode?: 'confirm' | 'edit';
  loading: boolean;
  onClose: () => void;
  onSubmit: (subtotal: string) => void;
}) {
  const isEdit = mode === 'edit';
  const [subtotal, setSubtotal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [prevOrderId, setPrevOrderId] = useState<string | null>(null);

  if (order && order.id !== prevOrderId) {
    setPrevOrderId(order.id);
    setSubtotal(order.subtotalAmount ? formatMoneyInput(order.subtotalAmount) : '');
    setError(null);
  }

  const subNum = Number(subtotal.replace(/\D/g, '')) || 0;

  const close = () => {
    setSubtotal('');
    setError(null);
    setPrevOrderId(null);
    onClose();
  };

  return (
    <Sheet
      open={!!order}
      title={isEdit ? "Mahsulot summasini o'zgartirish" : 'Mahsulot summasini kiritish'}
      description={
        isEdit
          ? "Xato kiritilgan summani to'g'rilang. Kuryer mahsulotni olgunga qadar o'zgartirishingiz mumkin."
          : "Mijoz bilan kelishilgan summani kiriting. Kuryer haqi avtomatik qo'shiladi."
      }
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
                setError('Mahsulot summasi kiritilishi shart (masalan: 60 000)');
                return;
              }
              setError(null);
              onSubmit(subNum.toString());
              close();
            }}
          >
            {isEdit ? 'Saqlash' : 'Kuryer chaqirish'}
          </Button>
        </>
      }
    >
      <div className="qd-stack" style={{ gap: 'var(--sp-3)', marginBottom: 'var(--sp-4)' }}>
        <Field
          label="Mahsulotlar summasi (so'mda)"
          type="text"
          inputMode="numeric"
          placeholder="Masalan: 60 000"
          value={subtotal}
          error={error}
          onChange={(e) => setSubtotal(formatMoneyInput(e.target.value))}
        />

        <div
          style={{
            padding: 'var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 'var(--text-label)',
          }}
        >
          <div className="qd-spread">
            <span>Mahsulotlar:</span>
            <strong>{formatMoney(subNum)} so'm</strong>
          </div>
          <p className="qd-muted" style={{ fontSize: '11px', margin: '6px 0 0' }}>
            Kuryer xizmat haqi jamiga avtomatik qo'shiladi.
          </p>
        </div>
      </div>
    </Sheet>
  );
}
