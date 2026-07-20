import { Button } from '@qorgon/design';
import { Glyph, type OrderView } from '../shared';

/**
 * Yetkazish bosqichlari.
 *
 * Mijoz telefoni shu yerda — kuryer buyurtmani allaqachon qabul qilgan.
 * Qo'ng'iroq tugmasi eng oson tegiladigan joyda: kuryer ko'pincha
 * mashina yoki mopedda va bir qo'l bilan ishlaydi.
 */
export function ActiveDeliveryActions({
  order,
  loading,
  onPickup,
  onTransit,
  onDeliver,
  onFail,
}: {
  order: OrderView;
  loading: boolean;
  onPickup: () => void;
  onTransit: () => void;
  onDeliver: () => void;
  onFail: () => void;
}) {
  return (
    <div className="qd-stack" style={{ width: '100%' }}>
      {order.customerPhone && (
        <div className="qd-spread">
          <span style={{ fontWeight: 600 }}>{order.customerName}</span>
          <Button
            size="sm"
            icon={<Glyph.Phone />}
            onClick={() => {
              window.location.href = `tel:${order.customerPhone}`;
            }}
          >
            Qo'ng'iroq
          </Button>
        </div>
      )}

      <div className="qd-inline">
        <Button size="sm" block loading={loading} onClick={onPickup}>
          Oldim
        </Button>
        <Button size="sm" block loading={loading} onClick={onTransit}>
          Yo'ldaman
        </Button>
      </div>

      <div className="qd-inline">
        <Button variant="primary" size="sm" block loading={loading} onClick={onDeliver}>
          Yetkazdim
        </Button>
        <Button variant="danger" size="sm" block onClick={onFail}>
          Yetkazolmadim
        </Button>
      </div>
    </div>
  );
}
