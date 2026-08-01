import { Navigate, Route, Routes as RouterRoutes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import useAppState from '../hooks/useAppState';
import { Routes, TAB_ROUTES } from '../routes';

import { confirmAction } from '../telegram/telegram';
import { OrderHistory } from '../screens/OrderHistory';
import { BalanceScreen } from '../screens/BalanceScreen';
import { EarningsScreen } from '../screens/EarningsScreen';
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
  const { session } = useAuth();
  const app = useAppState();
  const navigate = useNavigate();
  const location = useLocation();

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
              onStartOrder={async (storeId) => {
                const store = app.stores.find((s) => s.id === storeId);
                const storeName = store ? store.name : "do'konga";
                const ok = await confirmAction(
                  `"${storeName}" do'koniga buyurtma (aloqa so'rovi) yuborasizmi?`
                );
                if (ok) {
                  const success = await app.createOrder({ storeId });
                  if (success) {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }
              }}
              onOpenBalance={() => navigate(Routes.balance)}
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
              error={app.loadError}
              hasMore={app.hasMoreOrders}
              loadingMore={app.loadingMoreOrders}
              onLoadMore={app.loadMoreOrders}
              onBack={goBack}
              onRetry={() => window.location.reload()}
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
              error={app.loadError}
              hasMore={app.hasMoreTransactions}
              loadingMore={app.loadingMoreTransactions}
              onLoadMore={app.loadMoreTransactions}
              onBack={goBack}
              onRetry={() => window.location.reload()}
              onOpenOrder={openOrder}
            />
          }
        />

        <Route
          path={Routes.earnings}
          element={
            <EarningsScreen
              mode={app.isStoreOwner ? 'store' : 'courier'}
              stats={app.analytics}
              loading={app.analyticsLoading}
              error={app.analyticsError}
              onBack={goBack}
              onRetry={() => window.location.reload()}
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
              error={app.loadError}
              onRetry={() => window.location.reload()}
              onEdit={() => navigate(Routes.editProfile)}
              // Kodni faqat mijoz ishlata oladi — `INVITE_REDEEM`
              // ruxsati faqat unda. Boshqa rolda tugma ko'rsatilsa,
              // kiritilgan har qanday kod 403 qaytarardi.
              onOpenInvite={app.isCustomer ? () => navigate(Routes.invite) : undefined}
              onOpenBalance={app.isCustomer ? undefined : () => navigate(Routes.balance)}
              // Daromad/savdo statistikasi — faqat kuryer va do'kon egasida.
              onOpenEarnings={app.isCustomer ? undefined : () => navigate(Routes.earnings)}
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
            // Tugma yashirilgan bo'lsa ham yo'lning o'zi ochiq qolardi
            // (masalan orqaga qaytish tarixi orqali). Darvoza shu
            // yerda ham turadi.
            app.isCustomer ? (
              <InviteCodeScreen
                loading={app.actionLoading}
                error={app.actionError}
                onBack={goBack}
                onSubmit={(code) => {
                  void app.redeemCode(code).then(goHome).catch(() => undefined);
                }}
              />
            ) : (
              <Navigate to={Routes.home} replace />
            )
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
