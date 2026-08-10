import { useState } from 'react';
import { OrderStatus } from '@qorgon/types';
import { formatMoney } from '@qorgon/shared';
import {
  Card,
  EmptyState,
  ErrorState,
  InlineError,
  ListSkeleton,
  LoadingAnnouncer,
  OrderCode,
  Screen,
  SegmentedControl,
  StatusBadge,
} from '@qorgon/design';
import { Glyph, type OrderView } from './shared';
import { useBackButton } from '../telegram/useTelegramButtons';

type Filter = 'all' | 'completed' | 'cancelled';

const FILTERS = [
  { value: 'all' as const, label: 'Hammasi' },
  { value: 'completed' as const, label: 'Yetkazilgan' },
  { value: 'cancelled' as const, label: 'Bekor' },
];

export interface OrderHistoryProps {
  orders: OrderView[];
  loading: boolean;
  error: string | null;
  /** Keyingi sahifa yuklanmoqda (mavjud ro'yxat saqlanadi). */
  loadingMore?: boolean;
  loadMoreError?: string | null;
  hasMore?: boolean;
  onBack: () => void;
  onRetry: () => void;
  onLoadMore?: () => void;
  onOpenOrder: (orderId: string) => void;
}

/**
 * Buyurtmalar tarixi.
 *
 * Sana bo'yicha guruhlangan: foydalanuvchi tarixni "qachon" bo'yicha
 * eslaydi, "qaysi status" bo'yicha emas.
 */
export function OrderHistory({
  orders,
  loading,
  error,
  loadingMore,
  loadMoreError,
  hasMore,
  onBack,
  onRetry,
  onLoadMore,
  onOpenOrder,
}: OrderHistoryProps) {
  const [filter, setFilter] = useState<Filter>('all');
  useBackButton(onBack);

  const filtered = orders.filter((o) => {
    if (filter === 'completed') return o.status === OrderStatus.COMPLETED;
    if (filter === 'cancelled') return o.status === OrderStatus.CANCELLED;
    return true;
  });

  const groups = groupByDate(filtered);

  if (error) {
    return (
      <Screen>
        <h1 className="app-top__greeting">Tarix</h1>
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <h1 className="app-top__greeting">Tarix</h1>

      <SegmentedControl
        label="Buyurtma filtri"
        value={filter}
        options={FILTERS}
        onChange={setFilter}
      />

      {loading ? (
        <>
          <LoadingAnnouncer />
          <Card>
            <ListSkeleton rows={6} />
          </Card>
        </>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Glyph.Clock />}
          title={filter === 'all' ? 'Hali buyurtma yo\'q' : 'Bu filtrga mos buyurtma yo\'q'}
          description={
            filter === 'all'
              ? 'Yetkazilgan va bekor qilingan buyurtmalar shu yerda saqlanadi.'
              : undefined
          }
          {...(filter !== 'all'
            ? { action: { label: 'Filtrni tozalash', onClick: () => setFilter('all') } }
            : {})}
        />
      ) : (
        <>
          {groups.map(([date, items]) => (
            <section key={date} className="qd-section">
              <h2 className="date-divider">{date}</h2>
              <Card>
                {items.map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    style={{
                      width: '100%',
                      background: 'none',
                      border: 'none',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      padding: 'var(--sp-3) 0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 'var(--sp-2)',
                    }}
                    onClick={() => onOpenOrder(order.id)}
                  >
                    <div className="qd-spread" style={{ width: '100%', alignItems: 'center', gap: 'var(--sp-2)' }}>
                      <div className="qd-inline" style={{ gap: 8, alignItems: 'center', minWidth: 0, flex: 1 }}>
                        <OrderCode code={order.orderCode} />
                        <span
                          style={{
                            fontSize: '14px',
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {order.storeName}
                        </span>
                      </div>
                      <div style={{ flexShrink: 0 }}>
                        <StatusBadge status={order.status} pickedUpAt={order.pickedUpAt} />
                      </div>
                    </div>

                    <div className="qd-spread" style={{ width: '100%', fontSize: 'var(--text-caption)' }}>
                      <span className="qd-muted">
                        Jami: {formatMoney(order.totalAmount)} so'm
                      </span>
                    </div>
                  </button>
                ))}
              </Card>
            </section>
          ))}

          {/* Keyingi sahifa xatosi mavjud ro'yxatni O'CHIRMAYDI —
              20 ta yuklangan buyurtmani yo'qotish qabul qilib bo'lmas. */}
          {loadMoreError && <InlineError message={loadMoreError} onRetry={onLoadMore} />}

          {loadingMore && (
            <Card>
              <ListSkeleton rows={2} />
            </Card>
          )}

          {hasMore && !loadingMore && !loadMoreError && onLoadMore && (
            <button
              type="button"
              className="qd-btn qd-btn--secondary qd-btn--block"
              onClick={onLoadMore}
            >
              Ko'proq ko'rsatish
            </button>
          )}
        </>
      )}
    </Screen>
  );
}

/** Buyurtmalarni sana bo'yicha guruhlaydi, tartib saqlanadi. */
function groupByDate(orders: OrderView[]): Array<[string, OrderView[]]> {
  const map = new Map<string, OrderView[]>();

  for (const order of orders) {
    const key = new Date(order.createdAt).toLocaleDateString('uz-UZ', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const bucket = map.get(key);
    if (bucket) bucket.push(order);
    else map.set(key, [order]);
  }

  return [...map.entries()];
}
