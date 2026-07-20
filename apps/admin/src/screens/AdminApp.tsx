import { useState } from 'react';
import { useAuth } from '../AuthContext';
import { useAdminData } from '../useAdminData';
import { useRealtime } from '../useRealtime';
import {
  IconRefresh,
  IconUser,
  IconDashboard,
  IconStore,
  IconCourier,
  IconOrder,
  IconUsers,
  IconStats,
  IconNeighborhood,
  IconSuperAdmin,
  IconSettings,
  IconLogout,
} from './icons';
import { SuperAdminPanel } from './superadmin/SuperAdminPanel';
import { GlobalAdminPanel } from './global/GlobalAdminPanel';
import { StoreFormModal } from './modals/StoreFormModal';
import { CourierFormModal } from './modals/CourierFormModal';
import { BalanceAdjustModal } from './modals/BalanceAdjustModal';
import { InviteCodeModal } from './modals/InviteCodeModal';
import { NeighborhoodFormModal } from './modals/NeighborhoodFormModal';
import { SuperAdminFormModal } from './modals/SuperAdminFormModal';


/**
 * Admin paneli.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu fayl faqat KARKAS
 *
 *  Sarlavha, bildirishnoma banneri, real-time ulanish va oltita modal
 *  shu yerda. Panellarning mazmuni `superadmin/` va `global/` da,
 *  ma'lumot va amallar `useAdminData.ts` da (react-query).
 *
 *  Kimga qaysi panel: `App.tsx` bu komponentni faqat ADMIN yoki
 *  SUPER_ADMIN roli bilan render qiladi, boshqa rollar `/` ga
 *  yo'naltiriladi. Shuning uchun bu yerda uchinchi holat yo'q.
 * ══════════════════════════════════════════════════════════════════════
 */
export default function AdminApp() {
  const { session, loading, logout, fetchApi } = useAuth();

  const role = session?.activeRole?.role;
  const isGlobalAdmin = role === 'ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const [error, setError] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const admin = useAdminData({
    fetchApi,
    isAdmin: isGlobalAdmin,
    isSuperAdmin,
    defaultNeighborhoodId: session?.activeRole?.neighborhoodId,
    onError: (message) => setError(message || null),
  });

  // Boshlang'ich yuklash uchun `useEffect` KERAK EMAS: react-query
  // `enabled` bayrog'iga qarab o'zi so'raydi va rol o'zgarganda
  // kerakli so'rov ishga tushadi.
  const { actionLoading } = admin;

  /**
   * Real-time.
   *
   * Admin uchun har bir hodisaning matni muhim emas — u aniq bir
   * buyurtmani kuzatmayapti. Muhimi ro'yxat eskirmasligi, shuning
   * uchun ixtiyoriy hodisa ma'lumotni qayta yuklaydi.
   */
  const { status: realtimeStatus } = useRealtime({
    accessToken:
      session && session.accessToken !== 'mock-access-token' ? session.accessToken : null,
    role,
    handlers: {
      onEvent: () => void admin.refresh(),
      onResync: () => void admin.refresh(),
    },
  });

  // Rol almashtirish BU YERDA YO'Q. Bu sayt faqat boshqaruv uchun;
  // admin mijoz ham bo'lsa, mijoz ekranlariga Telegram mini-app
  // orqali kiradi. Ilgari bu tugma bor edi, chunki panel mini-app
  // ichida yashardi.

  return (
    <div className="admin-panel admin-layout">
      {notification && (
        <RealtimeBanner message={notification} onClose={() => setNotification(null)} />
      )}

      {/* ── Sidebar ──────────────────────────────────────────────────── */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <h2>Qo'rg'on Dostavka</h2>
          <ConnectionDot status={realtimeStatus} />
        </div>

        <nav className="sidebar-menu">
          {isGlobalAdmin ? (
            <>
              <button
                className={`menu-item ${admin.globalTab === 'stats' ? 'active' : ''}`}
                onClick={() => admin.setGlobalTab('stats')}
              >
                <IconStats />
                <span>Statistika</span>
              </button>
              <button
                className={`menu-item ${admin.globalTab === 'neighborhoods' ? 'active' : ''}`}
                onClick={() => admin.setGlobalTab('neighborhoods')}
              >
                <IconNeighborhood />
                <span>Mahallalar ({admin.neighborhoods.total})</span>
              </button>
              <button
                className={`menu-item ${admin.globalTab === 'superAdmins' ? 'active' : ''}`}
                onClick={() => admin.setGlobalTab('superAdmins')}
              >
                <IconSuperAdmin />
                <span>Super Adminlar</span>
              </button>
              <button
                className={`menu-item ${admin.globalTab === 'users' ? 'active' : ''}`}
                onClick={() => admin.setGlobalTab('users')}
              >
                <IconUsers />
                <span>Foydalanuvchilar ({admin.allUsers.total})</span>
              </button>
              <button
                className={`menu-item ${admin.globalTab === 'settings' ? 'active' : ''}`}
                onClick={() => admin.setGlobalTab('settings')}
              >
                <IconSettings />
                <span>Tariflar</span>
              </button>
            </>
          ) : (
            <>
              <button
                className={`menu-item ${admin.adminTab === 'dashboard' ? 'active' : ''}`}
                onClick={() => admin.setAdminTab('dashboard')}
              >
                <IconDashboard />
                <span>Dashboard</span>
              </button>
              <button
                className={`menu-item ${admin.adminTab === 'stores' ? 'active' : ''}`}
                onClick={() => admin.setAdminTab('stores')}
              >
                <IconStore />
                <span>Do'konlar ({admin.stores.total})</span>
              </button>
              <button
                className={`menu-item ${admin.adminTab === 'couriers' ? 'active' : ''}`}
                onClick={() => admin.setAdminTab('couriers')}
              >
                <IconCourier />
                <span>Kuryerlar ({admin.couriers.total})</span>
              </button>
              <button
                className={`menu-item ${admin.adminTab === 'orders' ? 'active' : ''}`}
                onClick={() => admin.setAdminTab('orders')}
              >
                <IconOrder />
                <span>Buyurtmalar ({admin.orders.total})</span>
              </button>
              <button
                className={`menu-item ${admin.adminTab === 'users' ? 'active' : ''}`}
                onClick={() => admin.setAdminTab('users')}
              >
                <IconUsers />
                <span>Foydalanuvchilar ({admin.userRoles.total})</span>
              </button>
              <button
                className={`menu-item ${admin.adminTab === 'settings' ? 'active' : ''}`}
                onClick={() => admin.setAdminTab('settings')}
              >
                <IconSettings />
                <span>Tariflar</span>
              </button>
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-profile">
            <IconUser />
            <div className="user-info">
              <span className="user-name">{session?.user.firstName}</span>
              {session?.activeRole?.neighborhoodName && (
                <span className="user-neighborhood">{session.activeRole.neighborhoodName}</span>
              )}
            </div>
          </div>
          <button className="btn-logout" onClick={logout}>
            <IconLogout />
            <span>Chiqish</span>
          </button>
        </div>
      </aside>

      {/* ── Asosiy kontent ───────────────────────────────────────────── */}
      <div className="main-area">
        <main className="content-container">
          {loading || admin.initialLoading ? (
            <div className="loading-state">
              <IconRefresh />
              <p style={{ marginTop: '12px' }}>Yuklanmoqda...</p>
            </div>
          ) : isGlobalAdmin ? (
            <GlobalAdminPanel admin={admin} error={error} loading={actionLoading} />
          ) : (
            <SuperAdminPanel
              admin={admin}
              neighborhoodName={session?.activeRole?.neighborhoodName}
              defaultNeighborhoodId={session?.activeRole?.neighborhoodId}
              error={error}
              loading={actionLoading}
            />
          )}
        </main>
      </div>

      {/* ── Modallar ─────────────────────────────────────────────────── */}

      {admin.storeModalOpen && (
        <StoreFormModal
          form={admin.storeForm}
          setForm={admin.setStoreForm}
          editing={Boolean(admin.editingStore)}
          loading={actionLoading}
          onSubmit={admin.handleAdminCreateOrUpdateStore}
          onClose={() => admin.setStoreModalOpen(false)}
        />
      )}

      {admin.courierModalOpen && (
        <CourierFormModal
          form={admin.courierForm}
          setForm={admin.setCourierForm}
          editing={Boolean(admin.editingCourier)}
          loading={actionLoading}
          onSubmit={admin.handleAdminCreateOrUpdateCourier}
          onClose={() => admin.setCourierModalOpen(false)}
        />
      )}

      {admin.adminBalanceModalOpen && admin.adminBalanceTarget && (
        <BalanceAdjustModal
          target={admin.adminBalanceTarget}
          form={admin.adminBalanceForm}
          setForm={admin.setAdminBalanceForm}
          loading={actionLoading}
          onSubmit={admin.handleAdminAdjustBalance}
          onClose={() => admin.setAdminBalanceModalOpen(false)}
        />
      )}

      {admin.inviteModalOpen && admin.createdInvite && (
        <InviteCodeModal
          invite={admin.createdInvite}
          onClose={() => admin.setInviteModalOpen(false)}
        />
      )}

      {admin.neighborhoodModalOpen && (
        <NeighborhoodFormModal
          form={admin.neighborhoodForm}
          setForm={admin.setNeighborhoodForm}
          editing={Boolean(admin.editingNeighborhood)}
          loading={actionLoading}
          onSubmit={admin.handleCreateOrUpdateNeighborhood}
          onClose={() => admin.setNeighborhoodModalOpen(false)}
        />
      )}

      {admin.superAdminModalOpen && (
        <SuperAdminFormModal
          form={admin.superAdminForm}
          setForm={admin.setSuperAdminForm}
          neighborhoods={admin.neighborhoodOptions}
          loading={actionLoading}
          onSubmit={admin.handleAddSuperAdmin}
          onClose={() => admin.setSuperAdminModalOpen(false)}
        />
      )}
    </div>
  );
}

/** Real-time ulanish holati — sarlavhadagi rangli nuqta. */
function ConnectionDot({ status }: { status: string }) {
  const color =
    status === 'connected'
      ? 'var(--color-success)'
      : status === 'connecting'
        ? 'var(--color-warning, #f59e0b)'
        : 'var(--color-danger)';

  const title =
    status === 'connected'
      ? 'Real-time ulangan'
      : status === 'connecting'
        ? 'Ulanmoqda...'
        : status === 'unauthorized'
          ? "Ruxsat yo'q — qayta kiring"
          : 'Ulanish uzildi, qayta urinilmoqda...';

  return (
    <span
      title={title}
      style={{
        display: 'inline-block',
        width: '8px',
        height: '8px',
        borderRadius: '50%',
        background: color,
      }}
    />
  );
}

function RealtimeBanner({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div
      className="fade-in"
      style={{
        position: 'fixed',
        top: '16px',
        left: '16px',
        right: '16px',
        background: 'rgba(15, 19, 42, 0.95)',
        border: '1px solid var(--color-primary-light)',
        padding: '16px',
        borderRadius: 'var(--radius-md)',
        zIndex: 2000,
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <p style={{ fontWeight: 'bold', color: '#fff', fontSize: '15px' }}>🔔 {message}</p>
        <button onClick={onClose} style={{ background: 'transparent', color: 'var(--text-secondary)' }}>
          ✕
        </button>
      </div>
    </div>
  );
}
