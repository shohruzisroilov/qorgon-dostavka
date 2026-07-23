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
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Barchasi');

  const activeOrder = orders.find((o) =>
    (ACTIVE_ORDER_STATUSES as readonly OrderStatus[]).includes(o.status),
  );

  // Dinamik toifalar ro'yxati
  const categories = [
    'Barchasi',
    ...Array.from(new Set(stores.map((s) => s.category).filter(Boolean))) as string[],
  ];

  const filteredStores = stores.filter((store) => {
    const matchesCategory =
      selectedCategory === 'Barchasi' || store.category === selectedCategory;
    const matchesSearch =
      !search ||
      store.name.toLowerCase().includes(search.toLowerCase()) ||
      (store.category && store.category.toLowerCase().includes(search.toLowerCase())) ||
      (store.address && store.address.toLowerCase().includes(search.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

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

          <Section title="Mahallangizdagi do'konlar" count={filteredStores.length}>
            {activeOrder && stores.length > 0 && (
              <p className="qd-muted" style={{ fontSize: 'var(--text-label)', margin: '0 0 var(--sp-3)' }}>
                Yangi buyurtma berish uchun avval joriy buyurtmangiz yakunlansin.
              </p>
            )}

            {/* Qidiruv va Toifalar (UX) */}
            {stores.length > 0 && (
              <div className="qd-stack" style={{ gap: 'var(--sp-3)', marginBottom: 'var(--sp-4)' }}>
                <div style={{ position: 'relative', width: '100%' }}>
                  <input
                    type="text"
                    placeholder="🔍 Do'kon yoki mahsulot turini qidirish..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--surface-raised)',
                      border: '1px solid var(--border)',
                      color: 'var(--ink)',
                      fontSize: 'var(--text-body)',
                      outline: 'none',
                      boxShadow: 'var(--shadow-flat)',
                    }}
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      style={{
                        position: 'absolute',
                        right: 12,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: 'var(--ink-muted)',
                        cursor: 'pointer',
                        fontSize: '14px',
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>

                {categories.length > 1 && (
                  <div
                    className="qd-inline"
                    style={{
                      overflowX: 'auto',
                      whiteSpace: 'nowrap',
                      paddingBottom: 4,
                      gap: 6,
                      scrollbarWidth: 'none',
                    }}
                  >
                    {categories.map((cat) => {
                      const isActive = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          style={{
                            padding: '6px 14px',
                            borderRadius: '999px',
                            border: isActive ? '1px solid var(--brand)' : '1px solid var(--border)',
                            background: isActive ? 'var(--brand)' : 'var(--surface-raised)',
                            color: isActive ? '#ffffff' : 'var(--ink)',
                            fontSize: 'var(--text-label)',
                            fontWeight: isActive ? 700 : 500,
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                          }}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {filteredStores.length === 0 ? (
              <EmptyState
                icon={<Glyph.Store />}
                title={stores.length === 0 ? "Hozircha do'kon yo'q" : "Ushbu qidiruv bo'yicha do'kon topilmadi"}
                description={
                  stores.length === 0
                    ? "Do'konlar qo'shilganda shu yerda ko'rinadi."
                    : "Boshqa so'z yozib ko'ring yoki filtrni tozalang."
                }
                {...(search || selectedCategory !== 'Barchasi'
                  ? {
                      action: {
                        label: 'Filtrni tozalash',
                        onClick: () => {
                          setSearch('');
                          setSelectedCategory('Barchasi');
                        },
                      },
                    }
                  : {})}
              />
            ) : (
              <div className="store-grid">
                {filteredStores.map((store) => {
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
                      <span className="store-tile__meta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <span>{store.category ?? store.address ?? 'Qishloq do\'koni'}</span>
                        <span style={{ fontSize: '11px', color: 'var(--brand)', fontWeight: 600 }}>⏱️ 15-25 min</span>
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
