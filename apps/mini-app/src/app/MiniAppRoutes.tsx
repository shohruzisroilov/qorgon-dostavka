import { useState } from 'react';
import { Navigate, Route, Routes as RouterRoutes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import useAppState from '../hooks/useAppState';
import { Routes, TAB_ROUTES } from '../routes';

import { CreateOrderScreen } from '../screens/CreateOrderScreen';
import { OrderHistory } from '../screens/OrderHistory';
import { BalanceScreen } from '../screens/BalanceScreen';
import { ProfileScreen, RoleSwitcherSheet, roleLabel } from '../screens/ProfileScreen';
import { InviteCodeScreen } from '../screens/InviteCodeScreen';
import type { OrderView } from '../screens/shared';

import { RoleDashboard, OrderDetailsRoute } from './RoleDashboard';
import { TabBar } from './TabBar';

/**
 * Mini-app marshrutlari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu fayl faqat MARSHRUT JADVALI: qaysi yo'lga qaysi ekran.
 *
 *  Ekranlarning o'zi `screens/` da, ma'lumot `useAppState` da, rolga
 *  qarab tanlash `RoleDashboard` da. Shuning uchun yangi ekran
 *  qo'shish uchun qayerga qarash kerakligi shubhasiz.
 * ══════════════════════════════════════════════════════════════════════
 */
export function MiniAppRoutes() {
  const { session, logout } = useAuth();
  const app = useAppState();
  const navigate = useNavigate();
  const location = useLocation();

  const [roleSheetOpen, setRoleSheetOpen] = useState(false);
  /** Mijoz bosh ekranda do'kon tanlagan bo'lsa — formada oldindan belgilanadi. */
  const [pickedStoreId, setPickedStoreId] = useState<string | null>(null);

  const orders = (app.orders ?? []) as OrderView[];
  const activeRole = session?.activeRole?.role;

  // Sessiya faqat FAOL rollarni olib keladi — kutilayotgan yoki
  // bloklangan rol tokenga umuman tushmaydi.
  const roleOptions = (session?.roles ?? []).map((r) => ({
    role: r.role as string,
    context: r.neighborhoodName,
    status: 'ACTIVE' as const,
  }));

  const goHome = () => navigate(Routes.home);
  const openOrder = (orderId: string) => navigate(Routes.orderDetails(orderId));

  /**
   * Orqaga qaytish.
   *
   * `navigate(-1)` — brauzer tarixi bo'yicha. Lekin foydalanuvchi
   * to'g'ridan-to'g'ri chuqur havola bilan kirgan bo'lsa (masalan
   * bildirishnomadan `/orders/123`), orqaga qaytadigan tarix yo'q —
   * shu holatda bosh sahifaga olib boramiz.
   */
  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate(Routes.home, { replace: true });
  };

  const showTabs = TAB_ROUTES.includes(location.pathname);

  return (
    <>
      <RouterRoutes>
        <Route
          path={Routes.home}
          element={
            <RoleDashboard
              app={app}
              orders={orders}
              firstName={session?.user.firstName ?? 'mijoz'}
              neighborhoodName={session?.activeRole?.neighborhoodName}
              onOpenOrder={openOrder}
              onStartOrder={(storeId) => {
                setPickedStoreId(storeId ?? null);
                navigate(Routes.createOrder);
              }}
              onOpenBalance={() => navigate(Routes.balance)}
            />
          }
        />

        <Route
          path={Routes.createOrder}
          element={
            <CreateOrderScreen
              stores={app.stores ?? []}
              initialStoreId={pickedStoreId}
              loading={app.actionLoading}
              error={app.localError}
              onBack={goBack}
              onSubmit={(input) => {
                void app.createOrder(input).then((ok) => {
                  // Xatoda ekran ochiq qoladi — mijoz uzun buyurtma
                  // matnini qaytadan yozmasligi kerak.
                  if (ok) goHome();
                });
              }}
            />
          }
        />

        <Route
          path="/orders/:orderId"
          element={<OrderDetailsRoute app={app} orders={orders} onBack={goBack} />}
        />

        <Route
          path={Routes.history}
          element={
            <OrderHistory
              orders={orders}
              loading={app.initialLoading}
              error={app.localError}
              onBack={goBack}
              onRetry={() => void app.loadDashboardData()}
              onOpenOrder={openOrder}
            />
          }
        />

        <Route
          path={Routes.balance}
          element={
            <BalanceScreen
              balance={app.balance}
              transactions={app.transactions ?? []}
              loading={app.initialLoading}
              error={app.localError}
              onBack={goBack}
              onRetry={() => void app.loadDashboardData()}
              onOpenOrder={openOrder}
            />
          }
        />

        <Route
          path={Routes.profile}
          element={
            <ProfileScreen
              fullName={`${session?.user.firstName ?? ''} ${session?.user.lastName ?? ''}`.trim()}
              phone={session?.user.phoneNumber}
              neighborhoodName={session?.activeRole?.neighborhoodName}
              roles={roleOptions}
              activeRole={activeRole}
              loading={app.initialLoading}
              error={app.localError}
              onRetry={() => void app.loadDashboardData()}
              onSwitchRole={(role) => void app.switchToRole(role)}
              onOpenInvite={() => navigate(Routes.invite)}
              onOpenBalance={app.isCustomer ? undefined : () => navigate(Routes.balance)}
              onLogout={logout}
            />
          }
        />

        <Route
          path={Routes.invite}
          element={
            <InviteCodeScreen
              loading={app.actionLoading}
              error={app.localError}
              onBack={goBack}
              onSubmit={(code) => {
                void app.redeemCode(code).then(goHome).catch(() => undefined);
              }}
            />
          }
        />

        {/* Noma'lum yo'l — bosh sahifaga. `replace` tarixni
            ifloslantirmasligi uchun. */}
        <Route path="*" element={<Navigate to={Routes.home} replace />} />
      </RouterRoutes>

      <RoleSwitcherSheet
        open={roleSheetOpen}
        roles={roleOptions}
        activeRole={activeRole}
        error={app.localError}
        onClose={() => setRoleSheetOpen(false)}
        onSelect={(role) => {
          setRoleSheetOpen(false);
          void app.switchToRole(role);
        }}
      />

      {showTabs && (
        <TabBar
          chip={
            roleOptions.length > 1 ? (
              <button type="button" className="role-chip" onClick={() => setRoleSheetOpen(true)}>
                {roleLabel(activeRole ?? '')}
              </button>
            ) : null
          }
        />
      )}
    </>
  );
}
