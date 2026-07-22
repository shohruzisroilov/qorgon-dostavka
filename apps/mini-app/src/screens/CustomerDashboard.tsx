import { ACTIVE_ORDER_STATUSES, OrderStatus } from '@qorgon/types';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  Section,
} from '@qorgon/design';
import { AppTop, ConnectionStrip, Glyph, OrderCard, type OrderView } from './shared';
import type { RealtimeStatus } from '../hooks/useRealtime';
import { haptic } from '../telegram/telegram';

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

      {/* Buyurtma berish — sahifa ichida, tepada. Faol buyurtma turganda ko'rsatilmaydi. */}
      {!loading && !activeOrder && stores.length > 0 && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(30, 136, 229, 0.12) 0%, rgba(30, 136, 229, 0.03) 100%)',
          border: '1px solid rgba(30, 136, 229, 0.3)',
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--sp-4)',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 'var(--sp-2)',
          boxShadow: 'var(--shadow-glow)',
          animation: 'qd-fade-in var(--transition)',
        }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--ink)', margin: 0 }}>Uydan chiqmasdan buyurtma bering!</h2>
          <p className="qd-muted" style={{ fontSize: '13px', margin: '0 0 var(--sp-2) 0', maxWidth: '30ch', lineHeight: '1.4' }}>
            Mahallangizdagi ochiq do'konlardan tez va oson mahsulotlar sotib oling.
          </p>
          <Button
            variant="primary"
            block
            onClick={() => {
              haptic.tap();
              onStartOrder();
            }}
          >
            Buyurtma berishni boshlash
          </Button>
        </div>
      )}

      {loading ? (
        <LoadingState />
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
