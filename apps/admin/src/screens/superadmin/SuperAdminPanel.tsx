import { Alert, Card } from 'antd';
import { StoresTab } from './StoresTab';
import { CouriersTab } from './CouriersTab';
import { OrdersTab } from './OrdersTab';
import { UsersTab } from './UsersTab';
import { SettingsTab } from '../SettingsTab';
import { StatsTab } from '../global/StatsTab';
import { AnalyticsDashboard } from '../AnalyticsDashboard';
import { TelegramHealthAlert } from '../TelegramHealthAlert';
import { useAuth } from '../../AuthContext';
import type { OverallStats } from '../admin-types';
import type { useAdminData } from '../../useAdminData';

type AdminData = ReturnType<typeof useAdminData>;

/** Statistika hali yuklanmaganda ko'rsatiladigan nol holat. */
const EMPTY_OVERALL: OverallStats = {
  totalOrders: 0,
  completedOrders: 0,
  cancelledOrders: 0,
  revenue: 0,
  deliveryVolume: 0,
  feesCollected: 0,
  activeStores: 0,
  activeCouriers: 0,
};

interface Props {
  admin: AdminData;
  neighborhoodName: string | null | undefined;
  defaultNeighborhoodId: string | null | undefined;
  error: string | null;
  loading: boolean;
  tab: string;
  onOpenBroadcast: () => void;
}

/**
 * SUPER_ADMIN paneli — bitta mahalla ichidagi to'liq boshqaruv.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu fayl faqat TAB JADVALI
 *
 *  Har bir tab o'z faylida, ma'lumot va amallar `useAdminData` da.
 *  Bu yerda qoladigan yagona mantiq — modal ochilishidan oldin
 *  formani to'ldirish, chunki "qaysi qatorga bosildi" faqat shu
 *  darajada ma'lum.
 *
 *  Tab'lar `destroyInactiveTabPane` SIZ: react-query kesh'i saqlanib
 *  qoladi, ya'ni tabga qaytganda ro'yxat darhol ko'rinadi va qayta
 *  so'rov yuborilmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function SuperAdminPanel({
  admin,
  neighborhoodName,
  defaultNeighborhoodId,
  error,
  loading,
  tab,
  onOpenBroadcast,
}: Props) {
  const { fetchApi } = useAuth();
  const stats = admin.globalStats;

  const items = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      children: (
        <div>
          <Card style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>
              Mahalla: {neighborhoodName || 'Biriktirilgan mahalla'}
            </h2>
            <p style={{ opacity: 0.7, fontSize: 13, marginTop: 4, marginBottom: 0 }}>
              Quyidagi barcha ko'rsatkichlar faqat o'z mahallangizga tegishli.
            </p>
          </Card>

          {/* Statistikadan OLDIN: bu raqam emas, darhol qo'ng'iroq
              qilishni talab qiladigan uzilish. Ro'yxat bo'sh bo'lsa
              komponent hech narsa chizmaydi. */}
          <TelegramHealthAlert apiFetch={fetchApi} />

          {/* Statistika server tomonda mahallaga cheklangan holda keladi. */}
          <StatsTab
            overall={stats?.overall ?? EMPTY_OVERALL}
            balances={stats?.balances ?? { totalStoreBalance: 0, totalCourierBalance: 0 }}
            couriers={stats?.couriers ?? []}
            stores={stats?.stores ?? []}
          />

          <div style={{ marginTop: 24 }}>
            <AnalyticsDashboard apiFetch={fetchApi} onOpenBroadcast={onOpenBroadcast} />
          </div>
        </div>
      ),
    },
    {
      key: 'stores',
      label: `Do'konlar (${admin.stores.total})`,
      children: (
        <StoresTab
          query={admin.stores}
          onCreate={() => {
            admin.setEditingStore(null);
            admin.setStoreForm({
              name: '',
              category: '',
              address: '',
              phoneNumber: '',
              neighborhoodId: defaultNeighborhoodId || '',
              commissionAmount: '',
            });
            admin.setStoreImageFile(null);
            admin.setStoreModalOpen(true);
          }}
          onEdit={(store) => {
            admin.setEditingStore(store);
            admin.setStoreForm({
              name: store.name,
              category: store.category || '',
              address: store.address || '',
              phoneNumber: store.phoneNumber || '',
              neighborhoodId: store.neighborhoodId,
              commissionAmount: store.commissionAmount ?? '',
            });
            admin.setStoreImageFile(null);
            admin.setStoreModalOpen(true);
          }}
          onToggleStatus={admin.handleAdminToggleStoreStatus}
          onAdjustBalance={(store) => {
            admin.setAdminBalanceTarget({ balanceId: store.id, ownerName: store.name });
            admin.setAdminBalanceForm({
              amount: '',
              direction: 'CREDIT',
              note: '',
            });
            admin.setAdminBalanceModalOpen(true);
          }}
          onCreateInvite={(storeId) => admin.handleAdminCreateInviteCode(storeId, 'STORE_OWNER')}
          onDelete={admin.handleDeleteStore}
        />
      ),
    },
    {
      key: 'couriers',
      label: `Kuryerlar (${admin.couriers.total})`,
      children: (
        <CouriersTab
          query={admin.couriers}
          onCreate={() => {
            admin.setEditingCourier(null);
            admin.setCourierForm({
              fullName: '',
              vehicleType: '',
              phoneNumber: '',
              neighborhoodId: defaultNeighborhoodId || '',
            });
            admin.setCourierModalOpen(true);
          }}
          onEdit={(courier) => {
            admin.setEditingCourier(courier);
            admin.setCourierForm({
              fullName: courier.fullName,
              vehicleType: courier.vehicleType || '',
              phoneNumber: courier.phoneNumber || '',
              neighborhoodId: courier.neighborhoodId,
            });
            admin.setCourierModalOpen(true);
          }}
          onToggleStatus={admin.handleAdminToggleCourierStatus}
          onAdjustBalance={(courier) => {
            admin.setAdminBalanceTarget({
              balanceId: courier.id,
              ownerName: courier.fullName,
            });
            admin.setAdminBalanceForm({
              amount: '',
              direction: 'CREDIT',
              note: '',
            });
            admin.setAdminBalanceModalOpen(true);
          }}
          onCreateInvite={(courierId) => admin.handleAdminCreateInviteCode(courierId, 'COURIER')}
          onDelete={admin.handleDeleteCourier}
        />
      ),
    },
    {
      key: 'orders',
      label: `Buyurtmalar (${admin.orders.total})`,
      children: (
        <OrdersTab
          query={admin.orders}
          loading={loading}
          onCancel={admin.handleAdminCancelOrder}
        />
      ),
    },
    {
      key: 'users',
      label: `Foydalanuvchilar (${admin.userRoles.total})`,
      children: (
        <UsersTab
          query={admin.userRoles}
          onToggleStatus={admin.handleAdminToggleUserRoleStatus}
          onRevertToCustomer={admin.handleRevertUserRoleToCustomer}
          onDelete={admin.handleDeleteUser}
        />
      ),
    },
    {
      key: 'settings',
      label: 'Tariflar',
      children: admin.adminSettings ? (
        <SettingsTab
          settings={admin.adminSettings}
          setSettings={admin.setAdminSettings}
          loading={loading}
          onSubmit={admin.handleAdminUpdateSettings}
          scope={{ kind: 'neighborhood', name: neighborhoodName || 'mahallangiz' }}
        />
      ) : null,
    },
  ];

  const activeItem = items.find((item) => item.key === tab);

  return (
    <div>
      {error && (
        <Alert type="error" message={error} showIcon closable style={{ marginBottom: 16 }} />
      )}

      {activeItem?.children}
    </div>
  );
}
