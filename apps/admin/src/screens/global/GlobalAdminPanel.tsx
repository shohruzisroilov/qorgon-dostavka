import { useState } from 'react';
import { Alert, Button } from 'antd';
import { StatsTab } from './StatsTab';
import { StatsFilters } from './StatsFilters';
import { NeighborhoodsTab } from './NeighborhoodsTab';
import { SuperAdminsTab } from './SuperAdminsTab';
import { AllUsersTab } from './AllUsersTab';
import { AnalyticsDashboard } from '../AnalyticsDashboard';
import { InsightsDashboard } from '../InsightsDashboard';
import { useAuth } from '../../AuthContext';
import type { OverallStats } from '../admin-types';
import type { useAdminData } from '../../useAdminData';

type AdminData = ReturnType<typeof useAdminData>;

interface Props {
  admin: AdminData;
  error: string | null;
  loading: boolean;
  tab: string;
  onOpenBroadcast: () => void;
}

const FilterIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6 }}>
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"></polygon>
  </svg>
);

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
 */
export function GlobalAdminPanel({ admin, error, loading, tab, onOpenBroadcast }: Props) {
  const { fetchApi } = useAuth();
  const stats = admin.globalStats;
  const [showFilters, setShowFilters] = useState(false);

  const items = [
    {
      key: 'stats',
      label: 'Dashboard',
      children: (
        <div>
          {/* Filtrni yoqish/o'chirish tugmasi */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
            <Button
              type={showFilters ? 'primary' : 'default'}
              onClick={() => setShowFilters(!showFilters)}
              style={{ display: 'flex', alignItems: 'center' }}
            >
              <FilterIcon />
              {showFilters ? 'Filtrlarni yopish' : 'Filtrlar'}
            </Button>
          </div>

          {showFilters && (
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
              onApply={() => {
                admin.loadAdminData();
                setShowFilters(false); // Qo'llangandan keyin yopamiz
              }}
            />
          )}

          <StatsTab
            overall={stats?.overall ?? EMPTY_OVERALL}
            balances={stats?.balances ?? { totalStoreBalance: 0, totalCourierBalance: 0 }}
            couriers={stats?.couriers ?? []}
            stores={stats?.stores ?? []}
          />

          {/* Analitika AYNAN shu filtrlar bilan yuklanadi — yuqoridagi
              `StatsTab` bilan bir xil davr. */}
          <div style={{ marginTop: 24 }}>
            <AnalyticsDashboard
              apiFetch={fetchApi}
              filters={admin.appliedStatsFilters}
              onOpenBroadcast={onOpenBroadcast}
            />
          </div>
        </div>
      ),
    },
    {
      /*
        Chuqur tahlil ALOHIDA tabda.

        So'rov og'ir (butun davr buyurtmalari, izohlar tarixi,
        foydalanuvchi kesimlari), shuning uchun u faqat shu tab
        ochilganda yuboriladi — Dashboard'ning tez ochilishi
        buzilmasin.
      */
      key: 'insights',
      label: 'Tahlil',
      children: <InsightsDashboard apiFetch={fetchApi} filters={admin.appliedStatsFilters} />,
    },
    {
      key: 'neighborhoods',
      label: 'Mahallalar',
      children: (
        <NeighborhoodsTab
          query={admin.neighborhoods}
          onCreate={() => {
            admin.setEditingNeighborhood(null);
            admin.setNeighborhoodForm({
              name: '',
              region: '',
            });
            admin.setNeighborhoodModalOpen(true);
          }}
          onEdit={(n) => {
            admin.setEditingNeighborhood(n);
            admin.setNeighborhoodForm({
              name: n.name,
              region: n.region || '',
            });
            admin.setNeighborhoodModalOpen(true);
          }}
          onDelete={(id) => admin.handleDeleteNeighborhood(id)}
          onToggleActive={admin.handleToggleNeighborhoodActive}
        />
      ),
    },
    {
      key: 'superAdmins',
      label: 'Super Adminlar',
      children: (
        <SuperAdminsTab
          query={admin.superAdmins}
          onCreate={() => {
            admin.setEditingSuperAdmin(null);
            admin.setSuperAdminForm({
              firstName: '',
              lastName: '',
              username: '',
              password: '',
              neighborhoodId: '',
            });
            admin.setSuperAdminModalOpen(true);
          }}
          onEdit={(user) => {
            admin.setEditingSuperAdmin(user);
            admin.setSuperAdminForm({
              firstName: user.firstName,
              lastName: user.lastName ?? '',
              username: user.username ?? '',
              // Parol ATAYLAB bo'sh: mavjud parol hech qachon
              // ko'rsatilmaydi va bo'sh qoldirilsa o'zgarmaydi.
              password: '',
              neighborhoodId: user.role?.neighborhoodId ?? '',
            });
            admin.setSuperAdminModalOpen(true);
          }}
          onToggleStatus={admin.handleAdminToggleUserRoleStatus}
          onDelete={admin.handleDeleteUser}
        />
      ),
    },
    {
      key: 'users',
      label: 'Foydalanuvchilar',
      children: (
        <AllUsersTab
          query={admin.allUsers}
          onToggleBlock={admin.handleToggleUserBlock}
          onResetPassword={admin.handleResetPassword}
          onDelete={admin.handleDeleteUser}
        />
      ),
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
