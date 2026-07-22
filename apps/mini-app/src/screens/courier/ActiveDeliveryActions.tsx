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
    <div className="qd-stack" style={{ width: '100%' }}>
      {order.storePhone && (
        <div className="qd-spread">
          <span style={{ fontWeight: 600 }}>{order.storeName}</span>
          <PhoneLink phone={order.storePhone} />
        </div>
      )}

      {order.customerPhone && (
        <div className="qd-spread">
          <span style={{ fontWeight: 600 }}>{order.customerName}</span>
          <PhoneLink phone={order.customerPhone} />
        </div>
      )}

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
