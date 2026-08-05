import { useEffect, useState } from 'react';
import { ACTIVE_ORDER_STATUSES, OrderStatus } from '@qorgon/types';
import { canCustomerCancelOrder } from '@qorgon/shared';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ListSkeleton,
  LoadingState,
  Screen,
  Section,
} from '@qorgon/design';
import { ActionErrorBanner, AppTop, ConnectionStrip, Glyph, OrderCard, type OrderView } from './shared';
import { useInfiniteScroll } from '../hooks/useInfiniteScroll';
import type { RealtimeStatus } from '../hooks/useRealtime';
import { resolveImageUrl } from '../utils/image-url';
import { CustomerCancelSheet } from './CustomerCancelSheet';

/**
 * Mijozga ko'rinadigan do'kon.
 *
 * Yopiq do'kon HAM shu ro'yxatda keladi (server faqat bloklangan/
 * faolsizlarni filtrlaydi) — `isOpen: false` bo'lsa karta "Yopiq"
 * yorlig'i bilan ko'rsatiladi va bosilmaydi.
 */
export interface StoreTile {
  id: string;
  name: string;
  category?: string | null;
  address?: string | null;
  isOpen: boolean;
  imageUrl?: string | null;
}

export interface CustomerDashboardProps {
  firstName: string;
  neighborhoodName?: string | null;
  orders: OrderView[];
  /** Hozirgacha yuklangan do'konlar — skroll pastga tushgani sari o'sadi. */
  stores: StoreTile[];
  hasMoreStores?: boolean;
  loadingMoreStores?: boolean;
  onLoadMoreStores?: () => void;
  loading: boolean;
  error: string | null;
  /** Bitta amal (masalan buyurtma bekor qilish) muvaffaqiyatsiz bo'lsa — butun ekran emas, banner. */
  actionError?: string | null;
  onDismissActionError?: () => void;
  realtimeStatus: RealtimeStatus;
  onRetry: () => void;
  onStartOrder: (storeId: string) => void;
  onOpenOrder: (orderId: string) => void;
  onCancelOrder: (orderId: string, reason?: string) => void;
  actionLoading: boolean;
}

/**
 * Mijoz ekrani.
 *
 * Faol buyurtma — eng tepada va eng katta. Mijoz ilovani aynan
 * "buyurtmam qayerda?" degan savol bilan ochadi; do'konlar ro'yxati
 * faqat undan keyin keladi.
 */
export function CustomerDashboard({
  firstName,
  neighborhoodName,
  orders,
  stores,
  hasMoreStores = false,
  loadingMoreStores = false,
  onLoadMoreStores,
  loading,
  error,
  actionError,
  onDismissActionError,
  realtimeStatus,
  onRetry,
  onStartOrder,
  onOpenOrder,
  onCancelOrder,
  actionLoading,
}: CustomerDashboardProps) {
  const [cancellingOrder, setCancellingOrder] = useState<OrderView | null>(null);

  const storesSentinelRef = useInfiniteScroll({
    hasMore: hasMoreStores && Boolean(onLoadMoreStores),
    loading: loadingMoreStores,
    onLoadMore: () => onLoadMoreStores?.(),
  });

  const activeOrder = orders.find((o) =>
    (ACTIVE_ORDER_STATUSES as readonly OrderStatus[]).includes(o.status),
  );

  // Yangi buyurtma berilganda yoki faol buyurtma holati paydo bo'lganda
  // sahifani avtomatik ravishda eng TEPAGA (faol buyurtma kartasiga) suradi.
  useEffect(() => {
    if (activeOrder) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeOrder?.id]);

  if (error) {
    return (
      <Screen>
        <AppTop greeting={`Salom, ${firstName}`} />
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppTop greeting={`Salom, ${firstName}`} subtitle={neighborhoodName ?? undefined} />

      <ConnectionStrip status={realtimeStatus} />
      <ActionErrorBanner message={actionError ?? null} onDismiss={onDismissActionError ?? (() => {})} />

      {loading ? (
        <LoadingState />
      ) : (
        <>
          {activeOrder && (
            <Section title="Jarayondagi buyurtma">
              <OrderCard order={activeOrder} attention onOpen={() => onOpenOrder(activeOrder.id)} showStorePhone>
                {canCustomerCancelOrder(activeOrder) ? (
                  <Button
                    variant="danger"
                    size="sm"
                    block
                    loading={actionLoading}
                    onClick={() => setCancellingOrder(activeOrder)}
                  >
                    Bekor qilish
                  </Button>
                ) : (
                  <p className="qd-muted" style={{ fontSize: 'var(--text-label)', margin: 0 }}>
                    Do'kon buyurtma summasini kiritdi. Bekor qilishni istasangiz do'kon
                    bilan bog'laning.
                  </p>
                )}
              </OrderCard>
            </Section>
          )}

          <Section title="Mahallangizdagi do'konlar" count={stores.length}>
            {activeOrder && stores.length > 0 && (
              <p className="qd-muted" style={{ fontSize: 'var(--text-label)', margin: '0 0 var(--sp-3)' }}>
                Yangi buyurtma berish uchun avval joriy buyurtmangiz yakunlansin.
              </p>
            )}

            {stores.length === 0 ? (
              <EmptyState
                icon={<Glyph.Store />}
                title="Hozircha do'kon yo'q"
                description="Do'konlar qo'shilganda shu yerda ko'rinadi."
              />
            ) : (
              <div className="qd-stack" style={{ gap: 'var(--sp-3)' }}>
                {stores.map((store) => {
                  const imageUrl = resolveImageUrl(store.imageUrl);
                  const canOrder = !activeOrder && store.isOpen;

                  return (
                    <div
                      key={store.id}
                      style={{
                        padding: 'var(--sp-3)',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--surface-raised)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 'var(--sp-3)',
                        opacity: store.isOpen ? 1 : 0.7,
                      }}
                    >
                      <div className="qd-inline" style={{ gap: 'var(--sp-3)', alignItems: 'center' }}>
                        <div
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 'var(--radius-sm)',
                            overflow: 'hidden',
                            background: 'var(--surface-sunken)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {imageUrl ? (
                            <img
                              src={imageUrl}
                              alt={store.name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              loading="lazy"
                            />
                          ) : (
                            <Glyph.Store />
                          )}
                        </div>

                        <div className="qd-stack" style={{ gap: 2, flex: 1 }}>
                          <div className="qd-spread" style={{ alignItems: 'center' }}>
                            <span style={{ fontWeight: 700, fontSize: '15px' }}>{store.name}</span>
                            {store.isOpen ? (
                              <Badge tone="done" dot>Ochiq</Badge>
                            ) : (
                              <Badge tone="idle" dot>Yopiq</Badge>
                            )}
                          </div>
                          <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                            {store.category ?? store.address ?? 'Qishloq do\'koni'}
                          </span>
                        </div>
                      </div>

                      <Button
                        variant={store.isOpen ? 'primary' : 'secondary'}
                        size="md"
                        block
                        disabled={!canOrder}
                        onClick={() => onStartOrder(store.id)}
                      >
                        {activeOrder
                          ? 'Joriy buyurtmangiz bor'
                          : store.isOpen
                          ? 'Buyurtma berish'
                          : 'Do\'kon hozir yopiq'}
                      </Button>
                    </div>
                  );
                })}

                {/*
                  Kuzatuv nuqtasi: ko'ringan zahoti keyingi 10 ta
                  do'kon so'raladi. Tugma emas — mijozdan har 10
                  do'kondan keyin bosishni talab qilish ro'yxatni
                  tugagandek ko'rsatardi.
                */}
                <div ref={storesSentinelRef} aria-hidden />

                {loadingMoreStores && <ListSkeleton rows={2} />}
              </div>
            )}
          </Section>
        </>
      )}

      <CustomerCancelSheet
        order={cancellingOrder}
        loading={actionLoading}
        onClose={() => setCancellingOrder(null)}
        onSubmit={(reason) => {
          if (!cancellingOrder) return;
          onCancelOrder(cancellingOrder.id, reason);
          setCancellingOrder(null);
        }}
      />
    </Screen>
  );
}
