import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from '../shared';

export function FailSheet({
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
    'Mijoz qo\'ng\'iroqqa javob bermadi',
    'Mijoz ko\'rsatilgan manzilda yo\'q',
    'Manzil noto\'g\'ri ko\'rsatilgan',
    'Mijoz mahsulotni olishdan voz kechdi',
    'Transportda texnik muammo yuz berdi',
  ];

  return (
    <Sheet
      open={!!order}
      title="Yetkazib bo'lmadi"
      description="Buyurtma yopiladi va do'kon xabardor qilinadi."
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
            Tasdiqlash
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
        placeholder="Nima uchun yetkazib bo'lmadi?"
        value={reason}
        error={error}
        onChange={(e) => setReason(e.currentTarget.value)}
      />
    </Sheet>
  );
}
