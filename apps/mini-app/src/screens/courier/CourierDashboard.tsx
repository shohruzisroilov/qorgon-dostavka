import { useState } from 'react';
import { OrderStatus } from '@qorgon/types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingAnnouncer,
  Money,
  OrderCardSkeleton,
  OrderCode,
  Screen,
  Section,
} from '@qorgon/design';
import { AppTop, ConnectionStrip, Glyph, OrderCard, ShiftControl, type OrderView } from '../shared';
import type { RealtimeStatus } from '../../hooks/useRealtime';
import { confirmAction, haptic } from '../../telegram/telegram';
import { ActiveDeliveryActions } from './ActiveDeliveryActions';
import { FailSheet } from './FailSheet';

export interface CourierDashboardProps {
  courier: { fullName: string; isOnline: boolean } | null;
  balance: { amount: string; isSufficient: boolean } | null;
  orders: OrderView[];
  loading: boolean;
  error: string | null;
  actionLoading: boolean;
  realtimeStatus: RealtimeStatus;
  onRetry: () => void;
  onToggleOnline: () => void;
  onAccept: (orderId: string) => void;
  onReject: (orderId: string) => void;
  onPickup: (orderId: string) => void;
  onTransit: (orderId: string) => void;
  onDeliver: (orderId: string) => void;
  onFail: (orderId: string, reason: string) => void;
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
    courier, orders, loading, error, actionLoading, realtimeStatus,
    onRetry, onToggleOnline, onAccept, onReject, onOpenOrder,
  } = props;

  const [failing, setFailing] = useState<OrderView | null>(null);

  const offers = orders.filter((o) => o.status === OrderStatus.COURIER_ASSIGNED);
  const active = orders.filter((o) => o.status === OrderStatus.IN_PROGRESS);

  if (error) {
    return (
      <Screen>
        <AppTop greeting="Kuryer" />
        <ErrorState onRetry={onRetry} />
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

      {loading ? (
        <>
          <LoadingAnnouncer />
          <Section title="Sizga taklif">
            <OrderCardSkeleton />
          </Section>
        </>
      ) : (
        <>
          <Section title="Sizga taklif" count={offers.length}>
            {offers.length === 0 ? (
              <EmptyState
                icon={<Glyph.Inbox />}
                title={courier?.isOnline ? 'Yangi taklif yo\'q' : 'Siz oflaynsiz'}
                description={
                  courier?.isOnline
                    ? 'Taklif kelganda telefon tebranadi.'
                    : 'Buyurtma olish uchun onlayn bo\'ling.'
                }
              />
            ) : (
              offers.map((order) => (
                <Card key={order.id} attention>
                  <div className="qd-spread" style={{ marginBottom: 'var(--sp-3)', alignItems: 'center' }}>
                    <OrderCode code={order.orderCode} />
                    {/* Narx do'kon bilan telefonda kelishiladi — kelishilmagan
                        buyurtmada 0 so'm ko'rsatish kuryerni chalg'itadi. */}
                    {order.deliveryFee && order.deliveryFee !== '0.00' && (
                      <div style={{
                        background: 'var(--done-bg)',
                        color: 'var(--done)',
                        padding: 'var(--sp-1) var(--sp-2)',
                        borderRadius: 'var(--radius-sm)',
                        fontWeight: 700,
                        boxShadow: 'var(--shadow-glow-success)',
                      }}>
                        <Money amount={order.deliveryFee} />
                      </div>
                    )}
                  </div>

                  <div className="qd-stack">
                    <span style={{ fontWeight: 600 }}>{order.storeName}</span>
                    {/* Manzilning faqat umumiy qismi — aniq uy raqami
                        qabul qilingandan keyin ochiladi. */}
                    {order.deliveryAddress && (
                      <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                        {order.deliveryAddress}
                      </span>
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
                      block
                      loading={actionLoading}
                      onClick={() => {
                        haptic.success();
                        onAccept(order.id);
                      }}
                    >
                      Qabul qilish
                    </Button>
                    <Button
                      variant="danger"
                      block
                      onClick={async () => {
                        const ok = await confirmAction(
                          'Buyurtma rad etilsinmi? U boshqa kuryerga o\'tadi.',
                        );
                        if (ok) onReject(order.id);
                      }}
                    >
                      Rad etish
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </Section>

          <Section title="Faol yetkazish" count={active.length}>
            {active.length === 0 ? (
              <EmptyState icon={<Glyph.Clock />} title="Faol yetkazish yo'q" />
            ) : (
              active.map((order) => (
                <OrderCard key={order.id} order={order} onOpen={() => onOpenOrder(order.id)}>
                  <ActiveDeliveryActions
                    order={order}
                    loading={actionLoading}
                    onPickup={() => props.onPickup(order.id)}
                    onTransit={() => props.onTransit(order.id)}
                    onDeliver={async () => {
                      const ok = await confirmAction('Buyurtma yetkazildi deb belgilansinmi?');
                      if (!ok) return;
                      haptic.success();
                      props.onDeliver(order.id);
                    }}
                    onFail={() => setFailing(order)}
                  />
                </OrderCard>
              ))
            )}
          </Section>
        </>
      )}

      <FailSheet
        order={failing}
        loading={actionLoading}
        onClose={() => setFailing(null)}
        onSubmit={(reason) => {
          if (!failing) return;
          haptic.warning();
          props.onFail(failing.id, reason);
          setFailing(null);
        }}
      />
    </Screen>
  );
}
