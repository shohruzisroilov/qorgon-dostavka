import { useState } from 'react';
import { Button, Field, Sheet } from '@qorgon/design';
import type { OrderView } from '../shared';

/**
 * Do'konchi buyurtmani to'xtatadi.
 *
 * Bitta oyna ikki holatga xizmat qiladi, chunki server uchun ikkalasi
 * ham bir xil amal — buyurtma sabab bilan CANCELLED ga o'tadi:
 *
 *   `reject` — do'kon hali tasdiqlamagan (taymer ketmoqda).
 *   `cancel` — tasdiqlangan buyurtma keyin to'xtatilyapti: kuryer
 *              topilmadi yoki mijoz qo'ng'iroq qilib voz kechdi.
 *
 * Matnlar ajratilgan: "rad etish" tasdiqlangan buyurtmada noto'g'ri
 * eshitiladi va do'konchi tugmani bosishga ikkilanadi. Tayyor sabablar
 * ham har bosqichda boshqacha — kuryer topilmagani faqat tasdiqdan
 * keyin bo'ladigan holat.
 */
export function RejectSheet({
  order,
  mode = 'reject',
  loading,
  onClose,
  onSubmit,
}: {
  order: OrderView | null;
  mode?: 'reject' | 'cancel';
  loading: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isCancel = mode === 'cancel';

  // Tayyor sabablar — do'konchi matn yozib o'tirmasligi kerak.
  const presets = isCancel
    ? [
        'Mahsulotni tayyorlash imkonsiz bo\'ldi',
        'Mijoz bekor qilishni so\'radi',
        'Mijoz bilan bog\'lanib bo\'lmadi',
        'Kuryer uzoq vaqt topilmadi',
      ]
    : [
        'Mahsulot zaxirada tugagan',
        'Do\'kon hozir o\'ta band',
        'Yetkazib berish hududimizdan tashqarida',
        'Buyurtma ma\'lumotida xatolik bor',
      ];

  const close = () => {
    setReason('');
    setError(null);
    onClose();
  };

  return (
    <Sheet
      open={!!order}
      title={isCancel ? 'Buyurtmani bekor qilish' : 'Buyurtmani rad etish'}
      description="Mijoz sababni ko'radi."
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
              if (!reason.trim()) {
                setError('Sababni tanlang yoki yozing');
                return;
              }
              setError(null);
              onSubmit(reason.trim());
              setReason('');
            }}
          >
            {isCancel ? 'Bekor qilish' : 'Rad etish'}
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
        placeholder={isCancel ? 'Nima uchun bekor qilinyapti?' : 'Nima uchun rad etilyapti?'}
        value={reason}
        error={error}
        onChange={(e) => setReason(e.currentTarget.value)}
      />
    </Sheet>
  );
}
