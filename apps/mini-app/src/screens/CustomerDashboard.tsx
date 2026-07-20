import { ACTIVE_ORDER_STATUSES, OrderStatus } from '@qorgon/types';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingAnnouncer,
  OrderCardSkeleton,
  Screen,
  Section,
  Skeleton,
} from '@qorgon/design';
import { AppTop, ConnectionStrip, Glyph, OrderCard, type OrderView } from './shared';
import type { RealtimeStatus } from '../hooks/useRealtime';
import { useMainButton } from '../telegram/useTelegramButtons';

/**
 * Mijozga ko'rinadigan do'kon.
 *
 * `isOpen` maydoni YO'Q va kerak emas: server mijoz uchun ro'yxatni
 * allaqachon `status=ACTIVE` va `isOpen=true` bo'yicha filtrlaydi
 * (`store.service.ts` §list). Ya'ni bu ro'yxatdagi har bir do'kon
 * ta'rifi bo'yicha ochiq.
 */
export interface StoreTile {
  id: string;
  name: string;
  category?: string | null;
  address?: string | null;
}

export interface CustomerDashboardProps {
  firstName: string;
  neighborhoodName?: string | null;
  orders: OrderView[];
  stores: StoreTile[];
  loading: boolean;
  error: string | null;
  realtimeStatus: RealtimeStatus;
  onRetry: () => void;
  onStartOrder: (storeId?: string) => void;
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

  // Bitta faol buyurtma cheklovi bor — shuning uchun faol buyurtma
  // turganda asosiy tugma yangi buyurtmani taklif qilmaydi.
  useMainButton({
    text: loading || error ? null : activeOrder ? null : 'Buyurtma berish',
    onClick: () => onStartOrder(),
    disabled: stores.length === 0,
  });

  if (error) {
    return (
      <Screen>
        <AppTop greeting={`Salom, ${firstName}`} />
        <ErrorState onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      {/* Mahalla nomi odatda "…Mahallasi" so'zini o'zida saqlaydi —
          yana qo'shsak "Qo'rg'on Mahallasi mahallasi" chiqadi. */}
      <AppTop greeting={`Salom, ${firstName}`} subtitle={neighborhoodName ?? undefined} />

      <ConnectionStrip status={realtimeStatus} />

      {loading ? (
        <>
          <LoadingAnnouncer />
          <Section title="Faol buyurtma">
            <OrderCardSkeleton />
          </Section>
          <Section title="Mahalladagi do'konlar">
            <div className="store-grid">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} height={78} radius={12} />
              ))}
            </div>
          </Section>
        </>
      ) : (
        <>
          <Section title="Faol buyurtma">
            {activeOrder ? (
              <OrderCard order={activeOrder} onOpen={() => onOpenOrder(activeOrder.id)}>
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
                description="Mahallangizdagi do'kondan buyurtma bering — do'konchi narxni aytadi va kuryer yetkazadi."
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
                title="Hozircha ochiq do'kon yo'q"
                description="Do'konlar ish boshlaganda shu yerda ko'rinadi."
              />
            ) : (
              <div className="store-grid">
                {stores.map((store) => (
                  <button
                    key={store.id}
                    type="button"
                    className="store-tile"
                    // Bitta faol buyurtma cheklovi bor — ikkinchisini
                    // boshlashga urinish serverdan 409 bilan qaytardi.
                    disabled={!!activeOrder}
                    onClick={() => onStartOrder(store.id)}
                  >
                    <span className="store-tile__name">{store.name}</span>
                    <span className="store-tile__meta">
                      {store.category ?? store.address ?? 'Do\'kon'}
                    </span>
                  </button>
                ))}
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
