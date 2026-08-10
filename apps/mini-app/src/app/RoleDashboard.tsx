import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { canCustomerCancelOrder } from '@qorgon/shared';
import { Button } from '@qorgon/design';
import { CustomerDashboard } from '../screens/CustomerDashboard';
import { StoreDashboard } from '../screens/store/StoreDashboard';
import { CourierDashboard } from '../screens/courier/CourierDashboard';
import { OrderDetails } from '../screens/OrderDetails';
import { CustomerCancelSheet } from '../screens/CustomerCancelSheet';
import { ReviewSheet } from '../screens/ReviewSheet';
import type { OrderView } from '../screens/shared';
import type { AppState } from './app-state';

// MARSHRUT KOMPONENTLARI
// ═══════════════════════════════════════════════════════════════════

/** Faol rolga qarab tegishli boshqaruv panelini ko'rsatadi. */
export function RoleDashboard({
  app,
  orders,
  firstName,
  neighborhoodName,
  onOpenOrder,
  onStartOrder,
  onOpenBalance,
}: {
  app: AppState;
  orders: OrderView[];
  firstName: string;
  neighborhoodName: string | null | undefined;
  onOpenOrder: (orderId: string) => void;
  onStartOrder: (storeId: string) => void;
  onOpenBalance: () => void;
}) {
  if (app.isStoreOwner) {
    return (
      <StoreDashboard
        store={app.storeData}
        balance={app.balance}
        orders={orders}
        loading={app.initialLoading}
        error={app.loadError}
        actionError={app.actionError}
        onDismissActionError={app.clearActionError}
        actionLoading={app.actionLoading}
        realtimeStatus={app.realtimeStatus}
        onRetry={() => window.location.reload()}
        onToggleShift={() => void app.handleToggleSmena()}
        onConfirmOrder={(id) => void app.confirmOrder(id)}
        onMarkOrderReady={(id, subtotal) => void app.markOrderReady(id, subtotal)}
        onUpdateSubtotal={(id, subtotal) => void app.updateOrderSubtotal(id, subtotal)}
        onRejectOrder={(id, reason) => void app.rejectOrder(id, reason)}
        onOpenOrder={onOpenOrder}
        onOpenBalance={onOpenBalance}
      />
    );
  }

  if (app.isCourier) {
    return (
      <CourierDashboard
        courier={app.courierData}
        balance={app.balance}
        orders={orders}
        loading={app.initialLoading}
        error={app.loadError}
        actionError={app.actionError}
        onDismissActionError={app.clearActionError}
        actionLoading={app.actionLoading}
        realtimeStatus={app.realtimeStatus}
        onRetry={() => window.location.reload()}
        onToggleOnline={() => void app.handleToggleSmena()}
        onAccept={(id) => void app.handleCourierAccept(id)}
        onReject={(id) => void app.handleCourierReject(id)}
        onPickup={(id) => void app.handleCourierPickup(id)}
        onDeliver={(id) => void app.handleCourierDeliver(id)}
        onRelease={(id, reason) => void app.releaseDelivery(id, reason)}
        onOpenOrder={onOpenOrder}
      />
    );
  }

  return (
    <CustomerDashboard
      firstName={firstName}
      neighborhoodName={neighborhoodName}
      orders={orders}
      stores={app.stores ?? []}
      hasMoreStores={app.hasMoreStores}
      loadingMoreStores={app.loadingMoreStores}
      onLoadMoreStores={app.loadMoreStores}
      loading={app.initialLoading}
      error={app.loadError}
      actionError={app.actionError}
      onDismissActionError={app.clearActionError}
      realtimeStatus={app.realtimeStatus}
      actionLoading={app.actionLoading}
      onRetry={() => window.location.reload()}
      onStartOrder={onStartOrder}
      onOpenOrder={onOpenOrder}
      onCancelOrder={(id, reason) => void app.cancelOrder(id, reason)}
    />
  );
}

export function OrderDetailsRoute({
  app,
  orders,
  onBack,
}: {
  app: AppState;
  orders: OrderView[];
  onBack: () => void;
}) {
  const { orderId } = useParams<{ orderId: string }>();
  const initialOrder = orders.find((o) => o.id === orderId) ?? null;

  const { data: detailData, isLoading, error, refetch } = useQuery({
    queryKey: ['order-detail', orderId],
    enabled: Boolean(orderId),
    queryFn: async () => {
      const res = await app.fetchApi(`/orders/${orderId}`);
      return res.data;
    },
  });

  const fullOrder = detailData
    ? {
        ...detailData,
        history: detailData.statusHistory?.map((h: any) => ({
          toStatus: h.toStatus,
          note: h.note,
          changedAt: h.createdAt,
        })),
      }
    : initialOrder;

  return (
    <OrderDetails
      order={fullOrder}
      loading={isLoading && !initialOrder}
      error={error ? 'not-found' : initialOrder || detailData ? null : 'not-found'}
      onBack={onBack}
      onRetry={() => void refetch()}
      viewerIsStore={app.isStoreOwner}
      viewerIsCourier={app.isCourier}
      viewerIsCustomer={app.isCustomer}
      actions={
        app.isCustomer && fullOrder ? (
          <div className="qd-stack" style={{ gap: 8, width: '100%' }}>
            <CustomerCancelAction app={app} order={fullOrder} />
            <CustomerReviewAction app={app} order={fullOrder} />
          </div>
        ) : undefined
      }
    />
  );
}

/**
 * Buyurtma sahifasidagi "Bekor qilish".
 *
 * Mijoz bexosdan bergan buyurtmani aynan shu sahifada ochib ko'radi —
 * tugma faqat ro'yxatda bo'lsa, u yerdan chiqib qidirishga majbur
 * bo'lardi. Ko'rinish qoidasi server bilan BIR XIL funksiyadan
 * (`canCustomerCancelOrder`) keladi.
 */
function CustomerCancelAction({ app, order }: { app: AppState; order: OrderView }) {
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!canCustomerCancelOrder(order)) return null;

  return (
    <>
      <Button
        variant="danger"
        block
        loading={app.actionLoading}
        onClick={() => setSheetOpen(true)}
      >
        Buyurtmani bekor qilish
      </Button>

      <CustomerCancelSheet
        order={sheetOpen ? order : null}
        loading={app.actionLoading}
        onClose={() => setSheetOpen(false)}
        onSubmit={(reason) => {
          void app.cancelOrder(order.id, reason);
          setSheetOpen(false);
        }}
      />
    </>
  );
}

function CustomerReviewAction({ app, order }: { app: AppState; order: OrderView }) {
  const [sheetOpen, setSheetOpen] = useState(false);

  if (order.status !== 'COMPLETED' || order.review) return null;

  return (
    <>
      <Button
        variant="primary"
        block
        loading={app.actionLoading}
        onClick={() => setSheetOpen(true)}
      >
        ⭐ Xizmat va platformani baholash
      </Button>

      <ReviewSheet
        order={sheetOpen ? order : null}
        loading={app.actionLoading}
        onClose={() => setSheetOpen(false)}
        onSubmit={(rating, comment) => {
          void app.submitOrderReview(order.id, rating, comment);
          setSheetOpen(false);
        }}
      />
    </>
  );
}
