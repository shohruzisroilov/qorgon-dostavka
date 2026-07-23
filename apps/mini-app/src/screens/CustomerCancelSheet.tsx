import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from './shared';

export function CustomerCancelSheet({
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

  const presets = [
    'Rejam o\'zgardi / Kerak emas',
    'Xato buyurtma berdim',
    'Uzoq kutilgani uchun',
    'Boshqa do\'kondan olmoqchiman',
  ];

  const close = () => {
    setReason('');
    setError(null);
    onClose();
  };

  return (
    <Sheet
      open={!!order}
      title="Buyurtmani bekor qilish"
      description="Sababni tanlang yoki yozing. Izoh do'konchiga ko'rinadi."
      onClose={close}
      footer={
        <>
          <Button block onClick={close}>
            Orqaga
          </Button>
          <Button
            variant="danger"
            block
            loading={loading}
            onClick={() => {
              const finalReason = reason.trim() || 'Mijoz bekor qildi';
              setError(null);
              onSubmit(finalReason);
              setReason('');
            }}
          >
            Bekor qilish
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
        label="Sabab (ixtiyoriy)"
        multiline
        placeholder="Nima uchun bekor qilmoqchisiz?"
        value={reason}
        error={error}
        onChange={(e) => setReason(e.currentTarget.value)}
      />
    </Sheet>
  );
}
