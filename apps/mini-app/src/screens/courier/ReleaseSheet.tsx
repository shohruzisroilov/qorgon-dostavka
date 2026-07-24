import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from '../shared';

/**
 * Buyurtmadan voz kechish oynasi (do'kondan olishdan oldin).
 *
 * Sabab do'konga yetkaziladi — u nega yangi kuryer izlash kerakligini
 * biladi. Voz kechilgan buyurtma bekor bo'lmaydi, boshqa bo'sh
 * kuryerlarga qaytadi.
 */
export function ReleaseSheet({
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
    'Transportda texnik muammo yuz berdi',
    'Do\'kongacha borishga ulgurmayman',
    'Shoshilinch shaxsiy sabab',
    'Do\'kon uzoq, boshqa kuryer olsin',
  ];

  return (
    <Sheet
      open={!!order}
      title="Buyurtmadan voz kechish"
      description="Buyurtma bekor bo'lmaydi — boshqa bo'sh kuryerlarga qaytadi."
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
            Voz kechish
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
        placeholder="Nega voz kechyapsiz?"
        value={reason}
        error={error}
        onChange={(e) => setReason(e.currentTarget.value)}
      />
    </Sheet>
  );
}
