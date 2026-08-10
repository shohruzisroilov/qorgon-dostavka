import { useState } from 'react';
import { Check, Edit3, MapPin, RefreshCw, SearchX, Star, Wallet, X } from 'lucide-react';
import { OrderStatus } from '@qorgon/types';
import { hasStoreSetAmount } from '@qorgon/shared';
import {
  Badge,
  Button,
  Card,
  Countdown,
  EmptyState,
  ErrorState,
  LoadingAnnouncer,
  Money,
  OrderCardSkeleton,
  OrderCode,
  Screen,
  Section,
  Spinner,
} from '@qorgon/design';
import { ActionErrorBanner, AppTop, ConnectionStrip, Glyph, OrderCard, PhoneLink, ShiftControl, type OrderView } from '../shared';
import type { RealtimeStatus } from '../../hooks/useRealtime';
import { useOrderAlertLoop } from '../../hooks/useOrderAlertLoop';
import { confirmAction, haptic } from '../../telegram/telegram';
import { RejectSheet } from './RejectSheet';
import { ConfirmSheet } from './ConfirmSheet';

export interface StoreDashboardProps {
  store: { name: string; isOpen: boolean; address?: string | null } | null;
  balance: { amount: string; minThreshold: string; isSufficient: boolean } | null;
  analytics?: {
    today?: { count: number; amount: string };
    month?: { count: number; amount: string };
    year?: { count: number; amount: string };
    reviews?: {
      averageRating: string;
      totalCount: number;
      items: Array<{
        id: string;
        rating: number;
        comment?: string | null;
        createdAt: string;
        customerName: string;
      }>;
    };
  } | null;
  orders: OrderView[];
  loading: boolean;
  error: string | null;
  /** Bitta amal (masalan "Ishni boshlash") muvaffaqiyatsiz bo'lsa — butun ekran emas, banner. */
  actionError?: string | null;
  onDismissActionError?: () => void;
  actionLoading: boolean;
  realtimeStatus: RealtimeStatus;
  onRetry: () => void;
  onToggleShift: () => void;
  onConfirmOrder: (orderId: string) => void;
  onMarkOrderReady?: (orderId: string, subtotal?: string) => void;
  onUpdateSubtotal?: (orderId: string, subtotal: string) => void;
  onRejectOrder: (orderId: string, reason: string) => void;
  onOpenOrder: (orderId: string) => void;
  onOpenBalance: () => void;
}

/**
 * Do'konchi ekrani.
 *
 * Yagona vazifasi — javob kutayotgan buyurtmani darhol ko'rsatish.
 * Taymer ketmoqda va javob berilmasa buyurtma avtomatik bekor bo'ladi,
 * shuning uchun bu blok har doim eng tepada va taymer eng katta
 * elementlardan biri.
 */
export function StoreDashboard(props: StoreDashboardProps) {
  const {
    store, balance, orders, loading, error, actionError, onDismissActionError,
    actionLoading, realtimeStatus, onRetry, onToggleShift, onOpenOrder, onOpenBalance,
  } = props;

  const [confirming, setConfirming] = useState<OrderView | null>(null);
  const [editingSubtotal, setEditingSubtotal] = useState<OrderView | null>(null);
  const [rejecting, setRejecting] = useState<OrderView | null>(null);
  const [cancelling, setCancelling] = useState<OrderView | null>(null);

  const waiting = orders.filter((o) => o.status === OrderStatus.WAITING_FOR_STORE);

  // Javob kutayotgan buyurtma bor ekan, ovoz qabul/rad etilguncha
  // takrorlanadi — Telegram push o'z-o'zidan bo'lmasa ham.
  useOrderAlertLoop(waiting.length);

  const active = orders.filter(
    (o) =>
      o.status !== OrderStatus.WAITING_FOR_STORE &&
      o.status !== OrderStatus.COMPLETED &&
      o.status !== OrderStatus.CANCELLED,
  );

  const toggleShift = async () => {
    if (store?.isOpen) {
      const ok = await confirmAction(
        'Ish yakunlansinmi? Yangi buyurtmalar qabul qilinmaydi.',
      );
      if (!ok) return;
    }
    haptic.tap();
    onToggleShift();
  };

  if (error) {
    return (
      <Screen>
        <AppTop greeting="Do'kon" />
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <AppTop
        greeting={store?.name ?? 'Do\'kon'}
        subtitle={store?.address ?? undefined}
        action={
          store && (
            <Badge tone={store.isOpen ? 'done' : 'idle'} dot>
              {store.isOpen ? 'Ochiq' : 'Yopiq'}
            </Badge>
          )
        }
      />

      {/* Ish boshqaruvi — tepada, sahifa ichida. Pastda faqat TabBar. */}
      {store && !loading && (
        <ShiftControl
          active={store.isOpen}
          loading={actionLoading}
          startLabel="Ishni boshlash"
          stopLabel="Ishni tugatish"
          activeText="Do'kon ochiq — buyurtmalar keladi"
          idleText="Buyurtma qabul qilish uchun ishni boshlang"
          onToggle={() => void toggleShift()}
        />
      )}

      <ConnectionStrip status={realtimeStatus} />
      <ActionErrorBanner message={actionError ?? null} onDismiss={onDismissActionError ?? (() => {})} />

      {/* Balans past bo'lsa — bu xato emas, ish to'xtaydigan holat.
          Shuning uchun doimiy va tushuntirish bilan. */}
      {balance && !balance.isSufficient && (
        <Card>
          <div className="qd-stack">
            <strong style={{ color: 'var(--stop)' }}>Balans chegaradan past</strong>
            <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
              Joriy balans <Money amount={balance.amount} /> — yangi buyurtma qabul
              qilish uchun kamida <Money amount={balance.minThreshold} /> kerak.
            </p>
            <Button variant="secondary" size="sm" onClick={onOpenBalance}>
              Balansni ko'rish
            </Button>
          </div>
        </Card>
      )}

      {loading ? (
        <>
          <LoadingAnnouncer />
          <Section title="Javob kutilmoqda">
            <OrderCardSkeleton />
            <OrderCardSkeleton />
          </Section>
        </>
      ) : (
        <>
          {waiting.length > 0 && (
            <Section title="Javob kutilmoqda" count={waiting.length}>
              {waiting.map((order) => (
                <Card key={order.id} attention>
                  <div className="qd-spread" style={{ marginBottom: 'var(--sp-3)', alignItems: 'center' }}>
                    <OrderCode code={order.orderCode} />
                    <Countdown expiresAt={order.expiresAt} size="lg" />
                  </div>

                  <div className="qd-stack" style={{ gap: 'var(--sp-2)' }}>
                    {order.customerName && (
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
                          <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>Mijoz:</span>
                          <strong style={{ fontSize: '15px' }}>{order.customerName}</strong>
                        </div>
                        {order.customerPhone && (
                          <span onClick={(e) => e.stopPropagation()}>
                            <PhoneLink phone={order.customerPhone} />
                          </span>
                        )}
                      </div>
                    )}

                    {order.deliveryAddress && (
                      <p className="qd-muted" style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 'var(--text-label)', margin: 0 }}>
                        <MapPin size={14} strokeWidth={2} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>Manzil: {order.deliveryAddress}</span>
                      </p>
                    )}

                    {order.customerNote && (
                      <div
                        style={{
                          padding: 'var(--sp-3)',
                          background: 'var(--surface-sunken)',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: 'var(--text-label)',
                        }}
                      >
                        <strong>Mijoz izohi:</strong> {order.customerNote}
                      </div>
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
                    {/* Qabul qilish DARHOL bo'ladi — taymer to'xtaydi.
                        Summa keyin, mijoz bilan gaplashgach, "Jarayonda"
                        bo'limida kuryer chaqirishda kiritiladi. */}
                    <Button
                      variant="primary"
                      size="md"
                      block
                      loading={actionLoading}
                      onClick={() => {
                        haptic.success();
                        props.onConfirmOrder(order.id);
                      }}
                    >
                      <Check size={18} strokeWidth={2.5} aria-hidden />
                      Qabul qilish
                    </Button>
                    <Button variant="danger" size="sm" block onClick={() => setRejecting(order)}>
                      <X size={16} strokeWidth={2.5} aria-hidden />
                      Rad etish
                    </Button>
                  </div>
                </Card>
              ))}
            </Section>
          )}

          <Section title="Jarayonda" count={active.length}>
            {active.length === 0 ? (
              <EmptyState icon={<Glyph.Clock />} title="Jarayondagi buyurtma yo'q" />
            ) : (
              active.map((order) => (
                <OrderCard key={order.id} order={order} onOpen={() => onOpenOrder(order.id)}>
                  {/* OrderCard `children` ni gorizontal qatorga (`qd-inline`)
                      o'raydi va bitta element deb kutadi — bir nechta
                      `block` tugma to'g'ridan-to'g'ri bersak, ular shu
                      qatorda yonma-yon siqilib ekrandan tashqariga
                      chiqib ketadi. Shuning uchun HAMMASI bitta vertikal
                      ustunga jamlanadi. */}
                  <div className="qd-stack" style={{ width: '100%' }}>
                    {order.customerName && (
                      <span style={{ fontWeight: 600, fontSize: '14px' }}>Mijoz: {order.customerName}</span>
                    )}
                    {order.customerPhone && (
                      <span onClick={(e) => e.stopPropagation()}>
                        <PhoneLink phone={order.customerPhone} />
                      </span>
                    )}
                    {order.status === OrderStatus.STORE_ACCEPTED && (
                      <>
                        {order.courierSearchFailedAt ? (
                          <>
                            {/* Summa allaqachon kiritilgan — to'g'ridan-to'g'ri
                                qayta chaqiramiz, oyna ochilmaydi. */}
                            <div
                              style={{
                                padding: 'var(--sp-2) var(--sp-3)',
                                background: 'var(--surface-sunken)',
                                borderRadius: 'var(--radius-sm)',
                                fontSize: 'var(--text-label)',
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--wait)', fontWeight: 600 }}>
                                <SearchX size={15} strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
                                Kuryer topilmadi — hech kim javob bermadi.
                              </span>
                            </div>
                            <Button
                              variant="primary"
                              size="sm"
                              block
                              loading={actionLoading}
                              onClick={() => {
                                haptic.success();
                                props.onMarkOrderReady?.(order.id);
                              }}
                            >
                              <RefreshCw size={16} strokeWidth={2.5} aria-hidden />
                              Qayta chaqirish
                            </Button>
                          </>
                        ) : (
                          // Yangi qabul: summa hali kiritilmagan — oyna ochiladi.
                          <Button
                            variant="primary"
                            size="sm"
                            block
                            onClick={() => setConfirming(order)}
                          >
                            <Wallet size={16} strokeWidth={2.5} aria-hidden />
                            Summa kiritish va kuryer chaqirish
                          </Button>
                        )}
                      </>
                    )}
                    {order.status === OrderStatus.COURIER_SEARCHING && (
                      <div
                        className="qd-inline"
                        style={{
                          alignItems: 'center',
                          gap: 'var(--sp-2)',
                          padding: 'var(--sp-2) var(--sp-3)',
                          background: 'var(--surface-sunken)',
                          borderRadius: 'var(--radius-sm)',
                        }}
                      >
                        <Spinner size={16} />
                        <span style={{ color: 'var(--brand)', fontWeight: 600 }}>
                          Kuryer qidirilmoqda
                        </span>
                      </div>
                    )}
                    {order.courierName && (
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
                          <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>Kuryer:</span>
                          <strong style={{ fontSize: '14px' }}>{order.courierName}</strong>
                        </div>
                        {order.courierPhone && (
                          <span onClick={(e) => e.stopPropagation()}>
                            <PhoneLink phone={order.courierPhone} />
                          </span>
                        )}
                      </div>
                    )}
                    {!order.pickedUpAt && (order.status !== OrderStatus.STORE_ACCEPTED || order.courierSearchFailedAt) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        block
                        onClick={() => setEditingSubtotal(order)}
                      >
                        <Edit3 size={15} strokeWidth={2} aria-hidden />
                        Summani o'zgartirish
                      </Button>
                    )}
                    {!hasStoreSetAmount(order.subtotalAmount) && (
                      <Button
                        variant="danger"
                        size="sm"
                        block
                        onClick={() => setCancelling(order)}
                      >
                        Bekor qilish
                      </Button>
                    )}
                  </div>
                </OrderCard>
              ))
            )}
          </Section>

          {props.analytics?.reviews && props.analytics.reviews.items.length > 0 && (
            <Section title={`Mijozlar fikri va baholari (⭐ ${props.analytics.reviews.averageRating})`}>
              <Card>
                <div className="qd-stack" style={{ gap: 'var(--sp-3)' }}>
                  {props.analytics.reviews.items.map((rev) => (
                    <div key={rev.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 'var(--sp-2)' }}>
                      <div className="qd-spread" style={{ alignItems: 'center' }}>
                        <strong style={{ fontSize: '14px' }}>{rev.customerName}</strong>
                        <div className="qd-inline" style={{ gap: 2, alignItems: 'center' }}>
                          <Star size={14} fill="#F59E0B" color="#F59E0B" />
                          <span style={{ fontWeight: 700, fontSize: '13px' }}>{rev.rating}</span>
                        </div>
                      </div>
                      {rev.comment && (
                        <p style={{ fontSize: 'var(--text-label)', margin: '4px 0 0', color: 'var(--ink)' }}>
                          "{rev.comment}"
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            </Section>
          )}
        </>
      )}

      <RejectSheet
        order={rejecting}
        loading={actionLoading}
        onClose={() => setRejecting(null)}
        onSubmit={(reason) => {
          if (!rejecting) return;
          props.onRejectOrder(rejecting.id, reason);
          setRejecting(null);
        }}
      />

      <RejectSheet
        order={cancelling}
        mode="cancel"
        loading={actionLoading}
        onClose={() => setCancelling(null)}
        onSubmit={(reason) => {
          if (!cancelling) return;
          haptic.warning();
          props.onRejectOrder(cancelling.id, reason);
          setCancelling(null);
        }}
      />

      <ConfirmSheet
        order={confirming}
        loading={actionLoading}
        onClose={() => setConfirming(null)}
        onSubmit={(subtotal) => {
          if (!confirming) return;
          haptic.success();
          props.onMarkOrderReady?.(confirming.id, subtotal);
          setConfirming(null);
        }}
      />

      <ConfirmSheet
        order={editingSubtotal}
        mode="edit"
        loading={actionLoading}
        onClose={() => setEditingSubtotal(null)}
        onSubmit={(subtotal) => {
          if (!editingSubtotal) return;
          haptic.success();
          props.onUpdateSubtotal?.(editingSubtotal.id, subtotal);
          setEditingSubtotal(null);
        }}
      />
    </Screen>
  );
}

