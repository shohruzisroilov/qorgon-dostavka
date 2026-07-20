import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from '../shared';

export function RejectSheet({
  order,
  loading,
  onClose,
  onSubmit,
}: {
  order: OrderView | null;
  loading: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Tayyor sabablar — do'konchi taymer ketayotganda matn yozib
  // o'tirmasligi kerak.
  const presets = ['Mahsulot tugagan', 'Hozir band', 'Manzil juda uzoq'];

  return (
    <Sheet
      open={!!order}
      title="Buyurtmani rad etish"
      description="Mijoz sababni ko'radi."
      onClose={onClose}
      footer={
        <>
          <Button block onClick={onClose}>
            Orqaga
          </Button>
          <Button
            variant="danger"
            block
            loading={loading}
            onClick={() => {
              if (!reason.trim()) {
                setError('Sababni tanlang yoki yozing');
                return;
              }
              setError(null);
              onSubmit(reason.trim());
              setReason('');
            }}
          >
            Rad etish
          </Button>
        </>
      }
    >
      <div className="qd-inline" style={{ flexWrap: 'wrap', marginBottom: 'var(--sp-4)' }}>
        {presets.map((p) => (
          <Button key={p} size="sm" onClick={() => setReason(p)}>
            {p}
          </Button>
        ))}
      </div>

      <Field
        label="Sabab"
        multiline
        placeholder="Nima uchun rad etilyapti?"
        value={reason}
        error={error}
        onChange={(e) => setReason(e.currentTarget.value)}
      />
    </Sheet>
  );
}

