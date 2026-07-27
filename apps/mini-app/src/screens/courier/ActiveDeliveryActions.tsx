import { Button } from '@qorgon/design';
import { Bike, Check, Package, Undo2 } from 'lucide-react';
import { formatMoney } from '@qorgon/shared';
import { PhoneLink, type OrderView } from '../shared';

/**
 * Yetkazish bosqichlari.
 *
 * Mijoz telefoni shu yerda — kuryer buyurtmani allaqachon qabul qilgan.
 * Do'kon telefoni ham shu yerda — olib ketishda kerak bo'lishi mumkin.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Ikki bosqich — `pickedUpAt` ga bog'liq:
 *
 *  1. HALI DO'KONDAN OLMAGAN (`pickedUpAt` yo'q): kuryer do'konga
 *     ketyapti. "Do'kondan oldim" (asosiy) va "Voz kechish" (buyurtma
 *     boshqa kuryerga qaytadi). Bu yagona joy voz kechish mumkin.
 *
 *  2. DO'KONDAN OLGAN (`pickedUpAt` bor): mahsulot kuryerda, endi faqat
 *     "Yetkazib berdim". Voz kechish tugmasi YO'Q — muammo bo'lsa do'kon
 *     bilan telefonda hal qilinadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function ActiveDeliveryActions({
  order,
  loading,
  onPickup,
  onDeliver,
  onRelease,
}: {
  order: OrderView;
  loading: boolean;
  onPickup: () => void;
  onDeliver: () => void;
  onRelease: () => void;
}) {
  const pickedUp = Boolean(order.pickedUpAt);

  return (
    <div className="qd-stack" style={{ width: '100%', gap: 'var(--sp-2)' }}>
      {order.storePhone && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: 'var(--sp-2) var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <div className="qd-inline" style={{ gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>Do'kon:</span>
            <strong style={{ fontSize: '14px' }}>{order.storeName}</strong>
          </div>
          <PhoneLink phone={order.storePhone} />
        </div>
      )}

      {order.customerPhone && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            padding: 'var(--sp-2) var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <div className="qd-inline" style={{ gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>Mijoz:</span>
            <strong style={{ fontSize: '14px' }}>{order.customerName}</strong>
          </div>
          <PhoneLink phone={order.customerPhone} />
        </div>
      )}

      {Number(order.deliveryFee) > 0 && (
        <div
          className="qd-spread"
          style={{
            padding: 'var(--sp-2) var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
            fontWeight: 700,
            color: 'var(--brand)',
            fontSize: '14px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Bike size={15} strokeWidth={2} aria-hidden />
            Xizmat haqqingiz (daromad):
          </span>
          <span>{formatMoney(order.deliveryFee)} so'm</span>
        </div>
      )}

      <div
        className="qd-stack"
        style={{
          marginTop: 'var(--sp-2)',
          paddingTop: 'var(--sp-2)',
          borderTop: '1px solid var(--border)',
          gap: 'var(--sp-2)',
        }}
      >
        {pickedUp ? (
          <Button variant="primary" size="md" block loading={loading} onClick={onDeliver}>
            <Check size={18} strokeWidth={2.5} aria-hidden />
            Yetkazib berdim
          </Button>
        ) : (
          <>
            <Button variant="primary" size="md" block loading={loading} onClick={onPickup}>
              <Package size={18} strokeWidth={2.5} aria-hidden />
              Do'kondan oldim
            </Button>
            <Button variant="danger" size="sm" block onClick={onRelease}>
              <Undo2 size={16} strokeWidth={2.5} aria-hidden />
              Voz kechish
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
