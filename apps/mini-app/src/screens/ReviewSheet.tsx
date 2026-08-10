import { useState } from 'react';
import { Star } from 'lucide-react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from './shared';

export function ReviewSheet({
  order,
  loading,
  onClose,
  onSubmit,
}: {
  order: OrderView | null;
  loading: boolean;
  onClose: () => void;
  onSubmit: (rating: number, comment?: string) => void;
}) {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setRating(5);
    setHoverRating(null);
    setComment('');
    setError(null);
    onClose();
  };

  const currentDisplayRating = hoverRating ?? rating;

  return (
    <Sheet
      open={!!order}
      title="Xizmat va platformani baholash"
      description="Buyurtmangiz va xizmat sifati bo'yicha fikringizni bildiring. Bu bizga platformani yaxshilashga yordam beradi."
      onClose={close}
      footer={
        <>
          <Button block onClick={close}>
            Bekor qilish
          </Button>
          <Button
            variant="primary"
            block
            loading={loading}
            onClick={() => {
              if (rating < 1 || rating > 5) {
                setError('Baho 1 dan 5 gacha bo\'lishi shart');
                return;
              }
              setError(null);
              onSubmit(rating, comment.trim() || undefined);
              close();
            }}
          >
            Baholashni yuborish
          </Button>
        </>
      }
    >
      <div className="qd-stack" style={{ gap: 'var(--sp-4)', marginBottom: 'var(--sp-4)', alignItems: 'center' }}>
        <div style={{ textAlign: 'center', marginTop: 'var(--sp-2)' }}>
          <span style={{ fontSize: '13px', color: 'var(--ink-muted)', display: 'block', marginBottom: 8 }}>
            Baho bering (1 dan 5 gacha yulduz):
          </span>
          <div style={{ display: 'inline-flex', gap: 8, justifyContent: 'center' }}>
            {[1, 2, 3, 4, 5].map((starIndex) => {
              const active = starIndex <= currentDisplayRating;
              return (
                <button
                  key={starIndex}
                  type="button"
                  onClick={() => setRating(starIndex)}
                  onMouseEnter={() => setHoverRating(starIndex)}
                  onMouseLeave={() => setHoverRating(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 4,
                    cursor: 'pointer',
                    color: active ? '#F59E0B' : 'var(--ink-muted)',
                    transition: 'transform 0.15s ease, color 0.15s ease',
                    transform: active ? 'scale(1.15)' : 'scale(1)',
                  }}
                  aria-label={`${starIndex} yulduz`}
                >
                  <Star size={28} fill={active ? '#F59E0B' : 'transparent'} strokeWidth={2} />
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p style={{ color: 'var(--stop)', fontSize: 'var(--text-label)', margin: 0 }}>{error}</p>
        )}

        <div style={{ width: '100%' }}>
          <Field
            label="Mijoz fikri / Izoh (ixtiyoriy)"
            type="text"
            placeholder="Platforma va xizmat bo'yicha fikr yoki taklifingizni yozing..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </div>
      </div>
    </Sheet>
  );
}
