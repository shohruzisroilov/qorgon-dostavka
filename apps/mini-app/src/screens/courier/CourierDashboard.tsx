import { useState } from 'react';
import { Bike, Check, MapPin, X } from 'lucide-react';
import { OrderStatus } from '@qorgon/types';
import { formatMoney } from '@qorgon/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingAnnouncer,
  OrderCardSkeleton,
  OrderCode,
  Screen,
  Section,
} from '@qorgon/design';
import { ActionErrorBanner, AppTop, ConnectionStrip, Glyph, OrderCard, PhoneLink, ShiftControl, type OrderView } from '../shared';
import { HomeScreenBanner } from '../HomeScreenBanner';
import type { RealtimeStatus } from '../../hooks/useRealtime';
import { useOrderAlertLoop } from '../../hooks/useOrderAlertLoop';
import { confirmAction, haptic } from '../../telegram/telegram';
import { ActiveDeliveryActions } from './ActiveDeliveryActions';
import { ReleaseSheet } from './ReleaseSheet';

export interface CourierDashboardProps {
  courier: { fullName: string; isOnline: boolean } | null;
  balance: { amount: string; isSufficient: boolean } | null;
  orders: OrderView[];
  loading: boolean;
  error: string | null;
  /** Bitta amal (masalan "Ishni boshlash") muvaffaqiyatsiz bo'lsa — butun ekran emas, banner. */
  actionError?: string | null;
  onDismissActionError?: () => void;
  actionLoading: boolean;
  realtimeStatus: RealtimeStatus;
  onRetry: () => void;
  onToggleOnline: () => void;
  onAccept: (orderId: string) => void;
  onReject: (orderId: string) => void;
  onPickup: (orderId: string) => void;
  onDeliver: (orderId: string) => void;
  onRelease: (orderId: string, reason: string) => void;
  onOpenOrder: (orderId: string) => void;
}

/**
 * Kuryer ekrani.
 *
 * ══════════════════════════════════════════════════════════════════
 *  Xavfsizlik bu yerda ko'rinadigan qoidaga aylanadi.
 *
 *  Kuryer buyurtmani QABUL QILMAGUNCHA mijozning ismi, telefoni va
 *  aniq manzili ko'rsatilmaydi — server ham bu maydonlarni yubormaydi
 *  (`realtime-events.md` §2). Kuryer taklifni rad etishi mumkin, va
 *  rad etilgan buyurtma ma'lumoti unda qolib ketmasligi kerak.
 *
 *  Shuning uchun taklif kartasi va faol yetkazish kartasi ataylab
 *  BOSHQA komponentlar: ular turli hajmdagi ma'lumot ko'rsatadi.
 * ══════════════════════════════════════════════════════════════════
 */
export function CourierDashboard(props: CourierDashboardProps) {
  const {
    courier, orders, loading, error, actionError, onDismissActionError,
    actionLoading, realtimeStatus,
    onRetry, onToggleOnline, onAccept, onReject, onOpenOrder,
  } = props;

  const [releasing, setReleasing] = useState<OrderView | null>(null);

  const offers = orders.filter(
    (o) => o.status === OrderStatus.COURIER_SEARCHING || o.status === OrderStatus.COURIER_ASSIGNED,
  );
  const active = orders.filter((o) => o.status === OrderStatus.IN_PROGRESS);

  // Bir vaqtda faqat bitta faol buyurtma. Kuryer band bo'lsa (joriy
  // yetkazishi bor), server yangi takliflarni RO'YXATGA umuman
  // qo'shmaydi (`order.scope` → `courierHasActiveOrder`), shuning uchun
  // bu yerda `offers` allaqachon bo'sh bo'ladi va alohida bloklash
  // shart emas. Server tomoni yagona haqiqat manbai.

  // Javob kutayotgan taklif bor ekan, ovoz qabul/rad etilguncha
  // takrorlanadi.
  useOrderAlertLoop(offers.length);

  if (error) {
    return (
      <Screen>
        <AppTop greeting="Kuryer" />
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppTop
        greeting={courier?.fullName ?? 'Kuryer'}
        subtitle={active.length > 0 ? `${active.length} ta faol yetkazish` : undefined}
        action={
          courier && (
            <Badge tone={courier.isOnline ? 'done' : 'idle'} dot>
              {courier.isOnline ? 'Onlayn' : 'Oflayn'}
            </Badge>
          )
        }
      />

      {/* Ish boshqaruvi — tepada, sahifa ichida (Telegram pastki tugmasi
          o'rniga). Faqat pastda TabBar qoladi. */}
      {courier && !loading && (
        <ShiftControl
          active={courier.isOnline}
          loading={actionLoading}
          startLabel="Ishni boshlash"
          stopLabel="Ishni tugatish"
          activeText="Ish boshlandi — yangi takliflar keladi"
          idleText="Buyurtma olish uchun ishni boshlang"
          onToggle={() => {
            haptic.tap();
            onToggleOnline();
          }}
        />
      )}

      <ConnectionStrip status={realtimeStatus} />
      <ActionErrorBanner message={actionError ?? null} onDismiss={onDismissActionError ?? (() => {})} />
      {/* Kuryerga ham xuddi do'konchidek: taklif push'i kelganda
          ilovani bir bosishda ochish uchun. */}
      <HomeScreenBanner />

      {loading ? (
        <>
          <LoadingAnnouncer />
          <Section title="Sizga taklif">
            <OrderCardSkeleton />
          </Section>
        </>
      ) : (
        <>
          {offers.length > 0 && (
            <Section title="Sizga taklif" count={offers.length}>
              {offers.map((order) => (
                <Card key={order.id} attention>
                  <div className="qd-spread" style={{ marginBottom: 'var(--sp-3)', alignItems: 'center' }}>
                    <OrderCode code={order.orderCode} />
                    {Number(order.deliveryFee) > 0 && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700, color: 'var(--brand)', fontSize: '15px' }}>
                        <Bike size={15} strokeWidth={2} aria-hidden />
                        {formatMoney(order.deliveryFee)} so'm
                      </span>
                    )}
                  </div>

                  <div className="qd-stack" style={{ gap: 'var(--sp-2)' }}>
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        padding: 'var(--sp-2) var(--sp-3)',
                        background: 'var(--surface-sunken)',
                        borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      <div className="qd-inline" style={{ gap: 6, alignItems: 'center' }}>
                        <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>Do'kon:</span>
                        <strong style={{ fontSize: '14px' }}>{order.storeName}</strong>
                      </div>
                      {order.storePhone && (
                        <span onClick={(e) => e.stopPropagation()}>
                          <PhoneLink phone={order.storePhone} />
                        </span>
                      )}
                    </div>

                    {order.deliveryAddress && (
                      <p className="qd-muted" style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 'var(--text-label)', margin: 0 }}>
                        <MapPin size={14} strokeWidth={2} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>Manzil: {order.deliveryAddress}</span>
                      </p>
                    )}
                  </div>

                  <div
                    className="qd-stack"
                    style={{
                      marginTop: 'var(--sp-4)',
                      paddingTop: 'var(--sp-3)',
                      borderTop: '1px solid var(--border)',
                      gap: 'var(--sp-2)',
                    }}
                  >
                    <Button
                      variant="primary"
                      size="md"
                      block
                      loading={actionLoading}
                      onClick={() => {
                        haptic.success();
                        onAccept(order.id);
                      }}
                    >
                      <Check size={18} strokeWidth={2.5} aria-hidden />
                      Qabul qilish
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      block
                      onClick={async () => {
                        const ok = await confirmAction(
                          'Buyurtma rad etilsinmi? U boshqa kuryerga o\'tadi.',
                        );
                        if (ok) onReject(order.id);
                      }}
                    >
                      <X size={16} strokeWidth={2.5} aria-hidden />
                      Rad etish
                    </Button>
                  </div>
                </Card>
              ))}
            </Section>
          )}

          <Section title="Faol yetkazish" count={active.length}>
            {active.length === 0 ? (
              <EmptyState icon={<Glyph.Clock />} title="Faol yetkazish yo'q" />
            ) : (
              active.map((order) => (
                <OrderCard key={order.id} order={order} onOpen={() => onOpenOrder(order.id)}>
                  <ActiveDeliveryActions
                    order={order}
                    loading={actionLoading}
                    onPickup={async () => {
                      const ok = await confirmAction(
                        'Buyurtmani do\'kondan oldingizmi? Shundan keyin voz kechib bo\'lmaydi.',
                      );
                      if (!ok) return;
                      haptic.success();
                      props.onPickup(order.id);
                    }}
                    onDeliver={async () => {
                      const ok = await confirmAction('Buyurtma yetkazildi deb belgilansinmi?');
                      if (!ok) return;
                      haptic.success();
                      props.onDeliver(order.id);
                    }}
                    onRelease={() => setReleasing(order)}
                  />
                </OrderCard>
              ))
            )}
          </Section>
        </>
      )}

      <ReleaseSheet
        order={releasing}
        loading={actionLoading}
        onClose={() => setReleasing(null)}
        onSubmit={(reason) => {
          if (!releasing) return;
          haptic.warning();
          props.onRelease(releasing.id, reason);
          setReleasing(null);
        }}
      />
    </Screen>
  );
}
