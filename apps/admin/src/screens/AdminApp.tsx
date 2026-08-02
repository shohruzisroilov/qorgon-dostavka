import { useState } from 'react';
import { Layout, Menu, Button, Avatar } from 'antd';
import { Bell, X } from 'lucide-react';
import { useNavigate, useLocation, Routes, Route, Navigate } from 'react-router-dom';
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
  IconInsights,
  IconNeighborhood,
  IconSuperAdmin,
  IconSettings,
  IconLogout,
} from './icons';
import { BroadcastModal } from './BroadcastModal';
import { SuperAdminPanel } from './superadmin/SuperAdminPanel';
import { GlobalAdminPanel } from './global/GlobalAdminPanel';
import { StoreFormModal } from './modals/StoreFormModal';
import { CourierFormModal } from './modals/CourierFormModal';
import { BalanceAdjustModal } from './modals/BalanceAdjustModal';
import { InviteCodeModal } from './modals/InviteCodeModal';
import { NeighborhoodFormModal } from './modals/NeighborhoodFormModal';
import { SuperAdminFormModal } from './modals/SuperAdminFormModal';

const { Sider, Content } = Layout;

/**
 * Admin paneli karkasi.
 *
 * Ant Design Layout, Sider, Content va Menu yordamida to'liq qorong'u minimal uslubda yozilgan.
 */
export default function AdminApp() {
  const { session, logout, fetchApi } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const role = session?.role?.role;
  const isGlobalAdmin = role === 'ADMIN';
  const isSuperAdmin = role === 'SUPER_ADMIN';

  const [error, setError] = useState<string | null>(null);
  const [notification, setNotification] = useState<string | null>(null);
  const [broadcastModalOpen, setBroadcastModalOpen] = useState(false);

  /**
   * Yon menyu holati.
   *
   * ══════════════════════════════════════════════════════════════════
   *  Mobilda menyu — QOPLAMA (overlay), surgich emas
   *
   *  `Layout` — flex qator, shuning uchun ochiq `Sider` kontentni
   *  yonga SIQADI. 360px ekranda 260px menyu kontentga 100px qoldiradi
   *  — amalda sahifa o'qib bo'lmas holga keladi. Shu sababli tor
   *  ekranda sider `position: fixed` bilan kontent USTIDAN chiqadi
   *  (`.admin-sider--overlay`), orqasida esa scrim turadi.
   * ══════════════════════════════════════════════════════════════════
   */
  const [isNarrow, setIsNarrow] = useState(false);
  const [menuCollapsed, setMenuCollapsed] = useState(false);

  const menuOverlayOpen = isNarrow && !menuCollapsed;

  // URL marshrutidan aktiv menyu kalitini aniqlash (boshlanishidagi "/" belgisini olib tashlaymiz)
  const currentKey = location.pathname === '/' ? 'dashboard' : location.pathname.substring(1);

  const admin = useAdminData({
    fetchApi,
    isAdmin: isGlobalAdmin,
    isSuperAdmin,
    // So'rovlar shu qiymat bo'yicha cheklanadi — ochiq bo'limga
    // keraksiz endpoint chaqirilmaydi.
    activeTab: currentKey,
    defaultNeighborhoodId: session?.role?.neighborhoodId,
    onError: (message) => setError(message || null),
  });

  const { actionLoading } = admin;

  useRealtime({
    accessToken: session?.accessToken ?? null,
    role,
    handlers: {
      onEvent: () => void admin.refresh(),
      onResync: () => void admin.refresh(),
    },
  });

  // Yon menyu elementlari
  const menuItems = isGlobalAdmin
    ? [
        { key: 'dashboard', icon: <IconStats />, label: 'Dashboard' },
        { key: 'insights', icon: <IconInsights />, label: 'Tahlil' },
        { key: 'neighborhoods', icon: <IconNeighborhood />, label: 'Mahallalar' },
        { key: 'super-admins', icon: <IconSuperAdmin />, label: 'Super Adminlar' },
        { key: 'users', icon: <IconUsers />, label: 'Foydalanuvchilar' },
      ]
    : [
        { key: 'dashboard', icon: <IconDashboard />, label: 'Dashboard' },
        { key: 'insights', icon: <IconInsights />, label: 'Tahlil' },
        { key: 'stores', icon: <IconStore />, label: "Do'konlar" },
        { key: 'couriers', icon: <IconCourier />, label: 'Kuryerlar' },
        { key: 'orders', icon: <IconOrder />, label: 'Buyurtmalar' },
        { key: 'users', icon: <IconUsers />, label: 'Foydalanuvchilar' },
        { key: 'settings', icon: <IconSettings />, label: 'Tariflar' },
      ];

  return (
    <Layout style={{ minHeight: '100vh', background: 'var(--surface-sunken)' }}>
      {notification && (
        <RealtimeBanner message={notification} onClose={() => setNotification(null)} />
      )}

      {/* ── Sidebar (Sider) ─────────────────────────────────────────── */}
      {/* Scrim: menyu ochiq bo'lganda kontentni xiralashtiradi va uni
          bosish menyuni yopadi — mobil qoplama uchun kutilgan xatti-harakat. */}
      {menuOverlayOpen && (
        <div
          className="admin-scrim"
          role="presentation"
          onClick={() => setMenuCollapsed(true)}
        />
      )}

      <Sider
        breakpoint="lg"
        collapsedWidth="0"
        width={260}
        theme="dark"
        collapsed={menuCollapsed}
        onCollapse={setMenuCollapsed}
        onBreakpoint={(broken) => {
          setIsNarrow(broken);
          // Tor ekranga o'tganda menyu yopiq boshlansin, kengga
          // qaytganda esa o'z-o'zidan ochilsin.
          setMenuCollapsed(broken);
        }}
        className={menuOverlayOpen ? 'admin-sider admin-sider--overlay' : 'admin-sider'}
        style={{
          background: 'var(--surface-sunken)',
          borderRight: '1px solid var(--border)',
          zIndex: 1001,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '24px 16px' }}>
          {/* Brend nomi */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, padding: '0 8px' }}>
            <h2 style={{
              fontSize: 16,
              fontWeight: 800,
              margin: 0,
              background: 'linear-gradient(135deg, var(--brand), var(--go-ink))',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              Qo'rg'on Dostavka
            </h2>
          </div>

          {/* Menyu */}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            <Menu
              theme="dark"
              mode="inline"
              selectedKeys={[currentKey]}
              onClick={({ key }) => {
                navigate(key === 'dashboard' ? '/' : `/${key}`);
                // Qoplama rejimida menyu o'zi yopilishi SHART — aks holda
                // u yangi sahifa ustida ochiq qolib, uni to'sib turadi.
                if (isNarrow) setMenuCollapsed(true);
              }}
              items={menuItems}
              style={{ background: 'transparent', borderRight: 0 }}
            />
          </div>

          {/* Profil va Chiqish */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 16, marginTop: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 8px 16px 8px' }}>
              {/* Ichida oq ikonka turadi — `--brand-solid`, `--brand` emas. */}
              <Avatar icon={<IconUser />} style={{ backgroundColor: 'var(--brand-solid)' }} />
              <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                  {session?.user.firstName}
                </span>
                {session?.role?.neighborhoodName && (
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                    {session.role.neighborhoodName}
                  </span>
                )}
              </div>
            </div>
            <Button
              type="primary"
              danger
              icon={<IconLogout />}
              onClick={logout}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 6,
                fontWeight: 600,
              }}
            >
              Chiqish
            </Button>
          </div>
        </div>
      </Sider>

      {/* ── Asosiy Kontent qismi (Router bilan) ─────────────────────── */}
      {/* `minWidth: 0` — flex bolasining standart `min-width: auto` qiymati
          uni ichidagi eng keng elementdan (masalan jadval) kichrayishga
          qo'ymaydi va butun sahifa gorizontal siljiydi. Nolga tushirish
          jadvalning O'ZI siljishiga imkon beradi. */}
      <Layout style={{ background: 'var(--surface-sunken)', minWidth: 0 }}>
        <Content className="admin-content">
          {admin.initialLoading ? (
            <div className="loading-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '100px 0', color: 'var(--ink-muted)' }}>
              <span style={{ display: 'inline-block', animation: 'qd-spin 1.5s linear infinite' }}>
                <IconRefresh />
              </span>
              <p style={{ marginTop: '12px' }}>Yuklanmoqda...</p>
            </div>
          ) : isGlobalAdmin ? (
            <Routes>
              <Route path="/" element={<GlobalAdminPanel tab="stats" admin={admin} error={error} loading={actionLoading} onOpenBroadcast={() => setBroadcastModalOpen(true)} />} />
              <Route path="/insights" element={<GlobalAdminPanel tab="insights" admin={admin} error={error} loading={actionLoading} onOpenBroadcast={() => setBroadcastModalOpen(true)} />} />
              <Route path="/neighborhoods" element={<GlobalAdminPanel tab="neighborhoods" admin={admin} error={error} loading={actionLoading} onOpenBroadcast={() => setBroadcastModalOpen(true)} />} />
              <Route path="/super-admins" element={<GlobalAdminPanel tab="superAdmins" admin={admin} error={error} loading={actionLoading} onOpenBroadcast={() => setBroadcastModalOpen(true)} />} />
              <Route path="/users" element={<GlobalAdminPanel tab="users" admin={admin} error={error} loading={actionLoading} onOpenBroadcast={() => setBroadcastModalOpen(true)} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          ) : (
            <Routes>
              <Route path="/" element={
                <SuperAdminPanel
                  tab="dashboard"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="/insights" element={
                <SuperAdminPanel
                  tab="insights"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="/stores" element={
                <SuperAdminPanel
                  tab="stores"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="/couriers" element={
                <SuperAdminPanel
                  tab="couriers"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="/orders" element={
                <SuperAdminPanel
                  tab="orders"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="/users" element={
                <SuperAdminPanel
                  tab="users"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="/settings" element={
                <SuperAdminPanel
                  tab="settings"
                  admin={admin}
                  neighborhoodName={session?.role?.neighborhoodName}
                  defaultNeighborhoodId={session?.role?.neighborhoodId}
                  error={error}
                  loading={actionLoading}
                  onOpenBroadcast={() => setBroadcastModalOpen(true)}
                />
              } />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          )}
        </Content>
      </Layout>

      {/* ── Modallar ─────────────────────────────────────────────────── */}

      <BroadcastModal
        visible={broadcastModalOpen}
        onClose={() => setBroadcastModalOpen(false)}
        apiFetch={fetchApi}
        neighborhoods={admin.neighborhoodOptions}
        isSuperAdmin={isSuperAdmin}
      />

      {admin.storeModalOpen && (
        <StoreFormModal
          form={admin.storeForm}
          setForm={admin.setStoreForm}
          editing={Boolean(admin.editingStore)}
          loading={actionLoading}
          imageFile={admin.storeImageFile}
          onImageFileChange={admin.setStoreImageFile}
          existingImageUrl={admin.editingStore?.imageUrl}
          onSubmit={admin.handleAdminCreateOrUpdateStore}
          onClose={() => {
            admin.setStoreModalOpen(false);
            admin.setStoreImageFile(null);
          }}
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
          editing={Boolean(admin.editingSuperAdmin)}
          loading={actionLoading}
          onSubmit={admin.handleAddSuperAdmin}
          onClose={() => {
            admin.setSuperAdminModalOpen(false);
            admin.setEditingSuperAdmin(null);
          }}
        />
      )}
    </Layout>
  );
}



function RealtimeBanner({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <div
      style={{
        position: 'fixed',
        top: '16px',
        left: '16px',
        right: '16px',
        background: 'var(--surface-raised)',
        border: '1px solid var(--border-strong)',
        padding: '16px',
        borderRadius: '6px',
        zIndex: 2000,
        boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--ink)', fontSize: '14px', margin: 0 }}>
          <Bell size={16} strokeWidth={2} aria-hidden style={{ flex: '0 0 auto', color: 'var(--brand)' }} />
          {message}
        </p>
        {/* Ikonka-tugmaga nom kerak: ekran o'quvchi "✕" ni o'qiy olmaydi. */}
        <button
          onClick={onClose}
          aria-label="Bildirishnomani yopish"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            /* 44px — barmoq uchun minimal maydon (WCAG 2.5.5). */
            width: 44,
            height: 44,
            flex: '0 0 auto',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--ink-muted)',
          }}
        >
          <X size={18} strokeWidth={2} aria-hidden />
        </button>
      </div>
    </div>
  );
}
