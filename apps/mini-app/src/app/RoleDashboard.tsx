import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { confirmAction } from '../telegram/telegram';
import { CustomerDashboard } from '../screens/CustomerDashboard';
import { StoreDashboard } from '../screens/store/StoreDashboard';
import { CourierDashboard } from '../screens/courier/CourierDashboard';
import { OrderDetails } from '../screens/OrderDetails';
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
        couriers={app.couriers ?? []}
        loading={app.initialLoading}
        error={app.loadError}
        actionError={app.actionError}
        onDismissActionError={app.clearActionError}
        actionLoading={app.actionLoading}
        realtimeStatus={app.realtimeStatus}
        onRetry={() => window.location.reload()}
        onToggleShift={() => void app.handleToggleSmena()}
        onConfirmOrder={(id, subtotal, fee) => void app.confirmOrder(id, subtotal, fee)}
        onMarkOrderReady={(id) => void app.markOrderReady(id)}
        onRejectOrder={(id, reason) => void app.rejectOrder(id, reason)}
        onAssignCourier={(id, courierId) => void app.assignCourierTo(id, courierId)}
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
        onDeliver={(id) => void app.handleCourierDeliver(id)}
        onFail={(id, reason) => void app.failDelivery(id, reason)}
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
      loading={app.initialLoading}
      error={app.loadError}
      actionError={app.actionError}
      onDismissActionError={app.clearActionError}
      realtimeStatus={app.realtimeStatus}
      actionLoading={app.actionLoading}
      onRetry={() => window.location.reload()}
      onStartOrder={onStartOrder}
      onOpenOrder={onOpenOrder}
      onCancelOrder={(id) => {
        void confirmAction('Buyurtma bekor qilinsinmi?').then((ok) => {
          if (ok) void app.cancelOrder(id);
        });
      }}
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
    />
  );
}
