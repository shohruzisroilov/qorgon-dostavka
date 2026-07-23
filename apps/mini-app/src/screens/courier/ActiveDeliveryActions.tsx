import { Button } from '@qorgon/design';
import { PhoneLink, type OrderView } from '../shared';

/**
 * Yetkazish bosqichlari.
 *
 * Mijoz telefoni shu yerda — kuryer buyurtmani allaqachon qabul qilgan.
 * Do'kon telefoni ham shu yerda — olib ketishda kerak bo'lishi mumkin.
 *
 * Ilgari bu yerda "Oldim"/"Yo'ldaman" degan oraliq tugmalar ham bor
 * edi — ular buyurtma HOLATINI o'zgartirmasdi, faqat tarixga eslatma
 * qo'shardi. Ikkita ortiqcha bosishdan boshqa foyda bermagani uchun
 * olib tashlandi — kuryer to'g'ridan-to'g'ri "Yetkazdim" bosadi.
 */
export function ActiveDeliveryActions({
  order,
  loading,
  onDeliver,
  onFail,
}: {
  order: OrderView;
  loading: boolean;
  onDeliver: () => void;
  onFail: () => void;
}) {
  return (
    <div className="qd-stack" style={{ width: '100%', gap: 'var(--sp-2)' }}>
      {order.storePhone && (
        <div
          className="qd-spread"
          style={{
            alignItems: 'center',
            padding: 'var(--sp-2) var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>Do'kon:</div>
            <strong style={{ fontSize: '14px' }}>{order.storeName}</strong>
          </div>
          <PhoneLink phone={order.storePhone} />
        </div>
      )}

      {order.customerPhone && (
        <div
          className="qd-spread"
          style={{
            alignItems: 'center',
            padding: 'var(--sp-2) var(--sp-3)',
            background: 'var(--surface-sunken)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <div>
            <div style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>Mijoz:</div>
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
          <span>🚴 Xizmat haqqingiz (Daromad):</span>
          <span>{Number(order.deliveryFee).toLocaleString('uz-UZ')} so'm</span>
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
        <Button variant="primary" size="md" block loading={loading} onClick={onDeliver}>
          ✅ Yetkazib berdim
        </Button>
        <Button variant="danger" size="sm" block onClick={onFail}>
          ❌ Yetkaza olmadim
        </Button>
      </div>
    </div>
  );
}
