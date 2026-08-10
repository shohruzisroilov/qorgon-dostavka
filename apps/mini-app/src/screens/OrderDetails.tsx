import { OrderStatus } from '@qorgon/types';
import { cleanNote, formatMoney } from '@qorgon/shared';
import {
  Card,
  ErrorState,
  LoadingAnnouncer,
  OrderCardSkeleton,
  OrderCode,
  Row,
  Screen,
  Section,
  Skeleton,
  StatusBadge,
  statusLabel,
} from '@qorgon/design';
import { Bike, ShoppingBasket, Star, Wallet } from 'lucide-react';
import { OrderLiveTracker, PhoneLink, moneyRowLabel, type OrderView } from './shared';
import { useBackButton } from '../telegram/useTelegramButtons';

export interface OrderHistoryEntry {
  toStatus: OrderStatus;
  note?: string | null;
  changedAt: string;
}

export interface OrderDetailsProps {
  order: (OrderView & { history?: OrderHistoryEntry[] }) | null;
  loading: boolean;
  error: string | null;
  onBack: () => void;
  onRetry: () => void;
  /** Rolga qarab beriladigan amallar. */
  actions?: React.ReactNode;
  /**
   * O'zining telefon raqamini o'ziga ko'rsatish ma'nosiz — masalan
   * do'konchi o'z buyurtmasini ochsa, "Do'kon" qatorida o'zining
   * raqami chiqmasligi kerak. Ism baribir ko'rinadi, faqat qo'ng'iroq
   * havolasi shu bayroqlar bilan yashiriladi.
   */
  viewerIsStore?: boolean;
  viewerIsCourier?: boolean;
  viewerIsCustomer?: boolean;
}

/**
 * Buyurtma tafsiloti.
 *
 * Bu yerda estafeta chizig'i to'liq holatda: yuqorida joriy bosqich,
 * pastda esa nima qachon bo'lgani. Ikkalasi bir ekranda bo'lgani uchun
 * "nega hali yetkazilmagan?" degan savolga javob qidirishga hojat
 * qolmaydi.
 */
export function OrderDetails({
  order,
  loading,
  error,
  onBack,
  onRetry,
  actions,
  viewerIsStore,
  viewerIsCourier,
  viewerIsCustomer,
}: OrderDetailsProps) {
  // Telegram'ning o'z orqaga tugmasi — foydalanuvchi aynan uni qidiradi.
  useBackButton(onBack);

  if (error) {
    return (
      <Screen>
        <ErrorState
          title="Buyurtma topilmadi"
          description="U bekor qilingan bo'lishi yoki sizga tegishli bo'lmasligi mumkin."
          onRetry={onRetry}
        />
      </Screen>
    );
  }

  if (loading || !order) {
    return (
      <Screen>
        <LoadingAnnouncer />
        <OrderCardSkeleton />
        <Skeleton height={120} radius={12} />
      </Screen>
    );
  }

  return (
    <Screen>
      <div className="qd-spread">
        <OrderCode code={order.orderCode} />
        <StatusBadge status={order.status} pickedUpAt={order.pickedUpAt} />
      </div>

      <Card>
        <OrderLiveTracker status={order.status} pickedUpAt={order.pickedUpAt} expiresAt={order.expiresAt} />
      </Card>

      {order.customerNote && (
        <Section title="Mijoz izohi">
          <Card>
            <p style={{ fontSize: 'var(--text-body)', margin: 0 }}>{order.customerNote}</p>
          </Card>
        </Section>
      )}

      {Number(order.totalAmount || order.subtotalAmount) > 0 && (
        <Section title="Hisobot (To'lov tafsilotlari)">
          <Card>
            <div className="qd-stack" style={{ gap: 8 }}>
              <div className="qd-spread">
                <span className="qd-muted" style={moneyRowLabel}>
                  <ShoppingBasket size={14} strokeWidth={2} aria-hidden />
                  Mahsulotlar summasi:
                </span>
                <strong>{formatMoney(order.subtotalAmount)} so'm</strong>
              </div>
              <div className="qd-spread">
                <span className="qd-muted" style={moneyRowLabel}>
                  <Bike size={14} strokeWidth={2} aria-hidden />
                  Dastavka haqqi:
                </span>
                <strong>{formatMoney(order.deliveryFee)} so'm</strong>
              </div>
              <div
                className="qd-spread"
                style={{
                  paddingTop: 8,
                  marginTop: 4,
                  borderTop: '1px solid var(--border)',
                  fontSize: '16px',
                  fontWeight: 700,
                  color: 'var(--brand)',
                }}
              >
                <span style={moneyRowLabel}>
                  <Wallet size={15} strokeWidth={2} aria-hidden />
                  Jami to'lov:
                </span>
                <span>{formatMoney(order.totalAmount)} so'm</span>
              </div>
            </div>
          </Card>
        </Section>
      )}

      {order.status === OrderStatus.CANCELLED && (order.cancelReason || order.history?.find(h => h.toStatus === OrderStatus.CANCELLED)?.note) && (
        <Section title="Bekor qilish sababi">
          <Card attention>
            <p style={{ fontSize: 'var(--text-body)', color: 'var(--stop)', margin: 0, fontWeight: 500 }}>
              {order.cancelReason || order.history?.find(h => h.toStatus === OrderStatus.CANCELLED)?.note}
            </p>
          </Card>
        </Section>
      )}

      {order.status === OrderStatus.COMPLETED && order.review && (
        <Section title="Mijoz bahosi va fikri">
          <Card>
            <div className="qd-stack" style={{ gap: 6 }}>
              <div className="qd-inline" style={{ gap: 4, alignItems: 'center' }}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    size={18}
                    fill={s <= (order.review?.rating ?? 0) ? '#F59E0B' : 'transparent'}
                    color={s <= (order.review?.rating ?? 0) ? '#F59E0B' : 'var(--ink-muted)'}
                  />
                ))}
                <strong style={{ marginLeft: 6, fontSize: '15px' }}>{order.review.rating} / 5</strong>
              </div>
              {order.review.comment && (
                <p style={{ fontSize: 'var(--text-body)', margin: '4px 0 0', color: 'var(--ink)' }}>
                  {order.review.comment}
                </p>
              )}
            </div>
          </Card>
        </Section>
      )}

      <Section title="Ishtirokchilar">
        <Card>
          <Row label="Do'kon">
            <ContactValue name={order.storeName} phone={viewerIsStore ? null : order.storePhone} />
          </Row>

          {order.courierName && (
            <Row label="Kuryer">
              <ContactValue
                name={order.courierName}
                phone={viewerIsCourier ? null : order.courierPhone}
              />
            </Row>
          )}

          {order.customerName && (
            <Row label="Mijoz">
              <ContactValue
                name={order.customerName}
                phone={viewerIsCustomer ? null : order.customerPhone}
              />
            </Row>
          )}

          {order.deliveryAddress && <Row label="Manzil">{order.deliveryAddress}</Row>}
        </Card>
      </Section>

      {order.history && order.history.length > 0 && (
        <Section title="Tarix">
          <Card>
            <div className="timeline">
              {order.history.map((entry, i) => {
                const isLast = i === order.history!.length - 1;
                const stopped = entry.toStatus === OrderStatus.CANCELLED;

                return (
                  <div className="timeline__item" key={`${entry.toStatus}-${entry.changedAt}`}>
                    <span
                      className={[
                        'timeline__dot',
                        isLast && !stopped && 'timeline__dot--current',
                        stopped && 'timeline__dot--stop',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-hidden
                    />
                    <div>
                      <div className="timeline__label">{statusLabel(entry.toStatus)}</div>
                      <div className="timeline__time">{formatDateTime(entry.changedAt)}</div>
                      {entry.note && cleanNote(entry.note) && (
                        <div className="qd-muted" style={{ fontSize: 'var(--text-label)', marginTop: 2 }}>
                          {cleanNote(entry.note)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </Section>
      )}

      {actions && <div className="qd-stack">{actions}</div>}
    </Screen>
  );
}

function ContactValue({ name, phone }: { name: string; phone?: string | null }) {
  if (!phone) return <span>{name}</span>;

  return (
    <span className="qd-stack" style={{ gap: 2, alignItems: 'flex-start' }}>
      <span data-selectable>{name}</span>
      <PhoneLink phone={phone} />
    </span>
  );
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('uz-UZ', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
