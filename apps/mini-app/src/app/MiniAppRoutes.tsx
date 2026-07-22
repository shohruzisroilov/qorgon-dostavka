import { useState } from 'react';
import { Navigate, Route, Routes as RouterRoutes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import useAppState from '../hooks/useAppState';
import { Routes, TAB_ROUTES } from '../routes';

import { CreateOrderScreen } from '../screens/CreateOrderScreen';
import { OrderHistory } from '../screens/OrderHistory';
import { BalanceScreen } from '../screens/BalanceScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';
import { InviteCodeScreen } from '../screens/InviteCodeScreen';
import { OnboardingScreen } from '../screens/OnboardingScreen';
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

  /** Mijoz bosh ekranda do'kon tanlagan bo'lsa — formada oldindan belgilanadi. */
  const [pickedStoreId, setPickedStoreId] = useState<string | null>(null);

  const orders = (app.orders ?? []) as OrderView[];

  // Foydalanuvchida bitta rol bor va uni o'zi almashtira olmaydi —
  // shuning uchun rol tanlash oynasi ham, tab'dagi rol chipi ham yo'q.
  const activeRole = session?.role?.role;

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

  // ── Mijoz onboarding gate ─────────────────────────────────────────
  //
  // Yangi mijoz mahallasiz va telefonsiz yaratiladi. Mahalla bo'lmasa
  // do'konlar ro'yxati 403 qaytaradi va bosh ekran xato ko'rsatadi.
  // Shuning uchun profil tugallanmaguncha boshqa hamma narsani yopib,
  // onboarding ekranini ko'rsatamiz. Faqat MIJOZ uchun — do'kon egasi
  // va kuryerning mahallasi tayinlash paytida o'rnatiladi.
  const needsOnboarding =
    app.isCustomer && (!session?.user.phoneNumber || !session?.role?.neighborhoodId);

  if (needsOnboarding) {
    return <OnboardingScreen onDone={() => void app.loadDashboardData()} />;
  }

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
              neighborhoodName={session?.role?.neighborhoodName}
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
              // Kuryer/do'konchida nom va telefon ADMIN yozuvidan
              // (`courierData`/`storeData`) keladi — mijozga ko'rinadigan
              // qiymat. Mijozda esa o'zi kiritgan `User` ma'lumoti.
              fullName={
                app.isStoreOwner
                  ? (app.storeData?.name ?? '')
                  : app.isCourier
                    ? (app.courierData?.fullName ?? '')
                    : `${session?.user.firstName ?? ''} ${session?.user.lastName ?? ''}`.trim()
              }
              phone={
                app.isStoreOwner
                  ? app.storeData?.phoneNumber
                  : app.isCourier
                    ? app.courierData?.phoneNumber
                    : session?.user.phoneNumber
              }
              neighborhoodName={session?.role?.neighborhoodName}
              activeRole={activeRole}
              // Faqat mijoz o'z profilini tahrirlaydi.
              canEdit={app.isCustomer}
              loading={app.initialLoading}
              error={app.localError}
              onRetry={() => void app.loadDashboardData()}
              onEdit={() => navigate(Routes.editProfile)}
              onOpenInvite={() => navigate(Routes.invite)}
              onOpenBalance={app.isCustomer ? undefined : () => navigate(Routes.balance)}
              onLogout={logout}
            />
          }
        />

        <Route
          path={Routes.editProfile}
          element={
            <EditProfileScreen
              onBack={goBack}
              onDone={() => {
                // Saqlangach dashboard'ni yangilaymiz (mahalla o'zgargan
                // bo'lsa do'konlar ro'yxati ham yangilanishi kerak) va
                // profilga qaytamiz.
                void app.loadDashboardData();
                goBack();
              }}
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

      {showTabs && <TabBar />}
    </>
  );
}
