import { OrderStatus } from '@qorgon/types';
import {
  Card,
  ErrorState,
  LoadingAnnouncer,
  Money,
  OrderCardSkeleton,
  OrderCode,
  RelayStrip,
  Row,
  Screen,
  Section,
  Skeleton,
  StatusBadge,
  statusLabel,
} from '@qorgon/design';
import { Glyph, type OrderView } from './shared';
import { Button } from '@qorgon/design';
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
        <StatusBadge status={order.status} />
      </div>

      <Card>
        <RelayStrip status={order.status} expiresAt={order.expiresAt} />
      </Card>

      <Section title="Buyurtma">
        <Card>
          {order.customerNote ? (
            <p style={{ fontSize: 'var(--text-body)' }}>{order.customerNote}</p>
          ) : (
            <p className="qd-muted">Izoh qoldirilmagan</p>
          )}
        </Card>
      </Section>

      {/* Narx faqat do'kon tasdiqlagandan keyin mavjud — undan oldin
          hammasi nol bo'ladi va uni ko'rsatish chalg'itadi. */}
      {order.status !== OrderStatus.WAITING_FOR_STORE && order.totalAmount !== '0.00' && (
        <Section title="Narx">
          <Card>
            {order.subtotalAmount && (
              <Row label="Mahsulotlar">
                <Money amount={order.subtotalAmount} />
              </Row>
            )}
            {order.deliveryFee && (
              <Row label="Yetkazish">
                <Money amount={order.deliveryFee} />
              </Row>
            )}
            <Row label={<strong>Jami</strong>}>
              <Money amount={order.totalAmount} />
            </Row>
          </Card>
        </Section>
      )}

      <Section title="Ishtirokchilar">
        <Card>
          <Row label="Do'kon">
            <ContactValue name={order.storeName} phone={order.storePhone} />
          </Row>

          {order.courierName && (
            <Row label="Kuryer">
              <ContactValue name={order.courierName} phone={order.courierPhone} />
            </Row>
          )}

          {order.customerName && (
            <Row label="Mijoz">
              <ContactValue name={order.customerName} phone={order.customerPhone} />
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
                      {entry.note && (
                        <div className="qd-muted" style={{ fontSize: 'var(--text-label)', marginTop: 2 }}>
                          {entry.note}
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
    <span className="qd-inline">
      <span data-selectable>{name}</span>
      <Button
        size="sm"
        variant="ghost"
        icon={<Glyph.Phone />}
        onClick={() => {
          window.location.href = `tel:${phone}`;
        }}
      >
        <span className="qd-sr-only">{name} ga qo'ng'iroq qilish</span>
      </Button>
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
