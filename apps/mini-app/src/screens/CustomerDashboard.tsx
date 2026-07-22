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
  onCancelOrder: (orderId: string) => void;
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
      {/* Mahalla nomi odatda "…Mahallasi" so'zini o'zida saqlaydi —
          yana qo'shsak "Qo'rg'on Mahallasi mahallasi" chiqadi. */}
      <AppTop greeting={`Salom, ${firstName}`} subtitle={neighborhoodName ?? undefined} />

      <ConnectionStrip status={realtimeStatus} />
      <ActionErrorBanner message={actionError ?? null} onDismiss={onDismissActionError ?? (() => {})} />

      {loading ? (
        <LoadingState />
      ) : (
        <>
          <Section title="Faol buyurtma">
            {activeOrder ? (
              <OrderCard order={activeOrder} onOpen={() => onOpenOrder(activeOrder.id)} showStorePhone>
                {canCancel(activeOrder.status) ? (
                  <Button
                    variant="danger"
                    size="sm"
                    block
                    loading={actionLoading}
                    onClick={() => onCancelOrder(activeOrder.id)}
                  >
                    Bekor qilish
                  </Button>
                ) : (
                  <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                    Do'kon buyurtmani qabul qilgan — bekor qilish uchun do'kon bilan
                    bog'laning.
                  </p>
                )}
              </OrderCard>
            ) : (
              <EmptyState
                icon={<Glyph.Inbox />}
                title="Faol buyurtmangiz yo'q"
                description="Mahallangizdagi do'kondan buyurtma bering — do'konchi sizga telefon qiladi va kuryer yetkazadi."
              />
            )}
          </Section>

          <Section title="Ochiq do'konlar" count={stores.length}>
            {/* Do'konlarni shunchaki xiralashtirib qo'yish "buzuq" deb
                o'qiladi. Nega bosib bo'lmasligini aytish kerak. */}
            {activeOrder && stores.length > 0 && (
              <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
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
                      // Ikki sabab bilan bosilmaydi: bitta faol buyurtma
                      // cheklovi (ikkinchisi serverdan 409 qaytarardi) YOKI
                      // do'kon hozir yopiq — mijoz buni ko'rishi kerak,
                      // ro'yxatdan butunlay yashirilmasligi kerak.
                      disabled={!!activeOrder || !store.isOpen}
                      onClick={() => onStartOrder(store.id)}
                    >
                      <div className="store-tile__image">
                        {imageUrl ? (
                          <img src={imageUrl} alt="" loading="lazy" />
                        ) : (
                          <Glyph.Store />
                        )}
                      </div>
                      <span className="qd-spread" style={{ width: '100%' }}>
                        <span className="store-tile__name">{store.name}</span>
                        {!store.isOpen && (
                          <Badge tone="idle" dot>Yopiq</Badge>
                        )}
                      </span>
                      <span className="store-tile__meta">
                        {store.category ?? store.address ?? 'Do\'kon'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Section>
        </>
      )}
    </Screen>
  );
}

/** Mijoz faqat do'kon tasdiqlagunga qadar bekor qila oladi. */
function canCancel(status: OrderStatus): boolean {
  return status === OrderStatus.NEW || status === OrderStatus.WAITING_FOR_STORE;
}
