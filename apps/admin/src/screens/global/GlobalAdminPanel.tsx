import { Alert } from 'antd';
import { StatsTab } from './StatsTab';
import { StatsFilters } from './StatsFilters';
import { NeighborhoodsTab } from './NeighborhoodsTab';
import { SuperAdminsTab } from './SuperAdminsTab';
import { AllUsersTab } from './AllUsersTab';
import { SettingsTab } from '../SettingsTab';
import type { OverallStats } from '../admin-types';
import type { useAdminData } from '../../useAdminData';

type AdminData = ReturnType<typeof useAdminData>;

interface Props {
  admin: AdminData;
  error: string | null;
  loading: boolean;
}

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

/**
 * Global ADMIN paneli — butun tizim bo'yicha.
 *
 * SUPER_ADMIN panelidan farqi: bu yerda mahallalar YARATILADI va
 * super-adminlar tayinlanadi. Kundalik operatsion boshqaruv
 * (do'kon/kuryer/buyurtma) esa mahalla super-adminining ishi.
 *
 * "Tariflar" tab'i ikkala panelda ham bor, lekin boshqa QATLAMNI
 * tahrirlaydi: bu yerda GLOBAL STANDART, u yerda mahalla qiymati.
 * Qaysi qatlam yozilishini backend `auth.activeRole` bo'yicha hal
 * qiladi — client hech qanday `neighborhoodId` yubormaydi.
 */
export function GlobalAdminPanel({ admin, error, loading }: Props) {
  const stats = admin.globalStats;

  const items = [
    {
      key: 'stats',
      label: 'Statistika',
      children: (
        <div>
          <StatsFilters
            startDate={admin.filterStartDate}
            setStartDate={admin.setFilterStartDate}
            endDate={admin.filterEndDate}
            setEndDate={admin.setFilterEndDate}
            neighborhoodId={admin.filterNeighborhoodId}
            setNeighborhoodId={admin.setFilterNeighborhoodId}
            storeId={admin.filterStoreId}
            setStoreId={admin.setFilterStoreId}
            courierId={admin.filterCourierId}
            setCourierId={admin.setFilterCourierId}
            neighborhoods={admin.neighborhoodOptions}
            stores={stats?.stores ?? []}
            couriers={stats?.couriers ?? []}
            loading={loading}
            onApply={admin.loadAdminData}
          />

          <StatsTab
            overall={stats?.overall ?? EMPTY_OVERALL}
            balances={stats?.balances ?? { totalStoreBalance: 0, totalCourierBalance: 0 }}
            couriers={stats?.couriers ?? []}
            stores={stats?.stores ?? []}
          />
        </div>
      ),
    },
    {
      key: 'neighborhoods',
      label: `Mahallalar (${admin.neighborhoods.total})`,
      children: (
        <NeighborhoodsTab
          query={admin.neighborhoods}
          onCreate={() => {
            admin.setEditingNeighborhood(null);
            admin.setNeighborhoodForm({
              name: '',
              region: '',
              centerLat: '',
              centerLng: '',
              radiusMeters: 5000,
            });
            admin.setNeighborhoodModalOpen(true);
          }}
          onEdit={(n) => {
            admin.setEditingNeighborhood(n);
            admin.setNeighborhoodForm({
              name: n.name,
              region: n.region || '',
              centerLat: n.centerLat != null ? String(n.centerLat) : '',
              centerLng: n.centerLng != null ? String(n.centerLng) : '',
              radiusMeters: n.radiusMeters || 5000,
            });
            admin.setNeighborhoodModalOpen(true);
          }}
        />
      ),
    },
    {
      key: 'superAdmins',
      label: 'Super Adminlar',
      children: (
        <SuperAdminsTab
          query={admin.allUsers}
          onCreate={() => {
            admin.setSuperAdminForm({ userId: '', neighborhoodId: '' });
            admin.setSuperAdminModalOpen(true);
          }}
          onRevoke={admin.handleRemoveSuperAdmin}
        />
      ),
    },
    {
      key: 'users',
      label: `Foydalanuvchilar (${admin.allUsers.total})`,
      children: (
        <AllUsersTab
          query={admin.allUsers}
          onToggleRoleStatus={admin.handleAdminToggleUserRoleStatus}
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
          scope={{ kind: 'global' }}
        />
      ) : null,
    },
  ];

  const activeItem = items.find((item) => item.key === admin.globalTab);

  return (
    <div>
      {error && (
        <Alert type="error" message={error} showIcon closable style={{ marginBottom: 16 }} />
      )}

      {activeItem?.children}
    </div>
  );
}
