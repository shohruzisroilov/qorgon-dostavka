import { useState } from 'react';
import { ACTIVE_ORDER_STATUSES, OrderStatus } from '@qorgon/types';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  Section,
} from '@qorgon/design';
import { ActionErrorBanner, AppTop, ConnectionStrip, Glyph, OrderCard, type OrderView } from './shared';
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
  stores: StoreTile[];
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

  const activeOrder = orders.find((o) =>
    (ACTIVE_ORDER_STATUSES as readonly OrderStatus[]).includes(o.status),
  );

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
            <Section title="Faol buyurtmangiz">
              <OrderCard order={activeOrder} attention onOpen={() => onOpenOrder(activeOrder.id)} showStorePhone>
                {canCancel(activeOrder.status) ? (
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
                    Do'kon buyurtmani qabul qilgan — bekor qilish uchun do'kon bilan bog'laning.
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
              <div className="store-grid">
                {stores.map((store) => {
                  const imageUrl = resolveImageUrl(store.imageUrl);
                  return (
                    <button
                      key={store.id}
                      type="button"
                      className="store-tile"
                      disabled={!!activeOrder || !store.isOpen}
                      onClick={() => onStartOrder(store.id)}
                    >
                      <div className="store-tile__image">
                        {imageUrl ? (
                          <img src={imageUrl} alt={store.name} loading="lazy" />
                        ) : (
                          <Glyph.Store />
                        )}
                      </div>
                      <span className="qd-spread" style={{ width: '100%', alignItems: 'center' }}>
                        <span className="store-tile__name">{store.name}</span>
                        {store.isOpen ? (
                          <Badge tone="done" dot>Ochiq</Badge>
                        ) : (
                          <Badge tone="idle" dot>Yopiq</Badge>
                        )}
                      </span>
                      <span className="store-tile__meta">
                        {store.category ?? store.address ?? 'Qishloq do\'koni'}
                      </span>
                    </button>
                  );
                })}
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

/** Mijoz faqat do'kon tasdiqlagunga qadar bekor qila oladi. */
function canCancel(status: OrderStatus): boolean {
  return status === OrderStatus.NEW || status === OrderStatus.WAITING_FOR_STORE;
}
