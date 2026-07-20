import { useEffect, useState } from 'react';
import type React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTableQuery } from './useTableQuery';
import type {
  AdminTabType,
  BalanceForm,
  CourierForm,
  NeighborhoodForm,
  StoreForm,
  SuperAdminForm,
} from './form-types';
import type {
  AdminCourier,
  AdminOrder,
  AdminSettings,
  AdminStore,
  AdminUserRole,
  BalanceTarget,
  CreatedInvite,
  GlobalStats,
  GlobalTabType,
  GlobalUser,
  Neighborhood,
} from './screens/admin-types';

type FetchApi = (path: string, init?: RequestInit) => Promise<any>;

/** Statistika filtrlari — qo'llanganda so'rovga qo'shiladi. */
interface StatsFilters {
  startDate: string;
  endDate: string;
  neighborhoodId: string;
  storeId: string;
  courierId: string;
}

const EMPTY_FILTERS: StatsFilters = {
  startDate: '',
  endDate: '',
  neighborhoodId: '',
  storeId: '',
  courierId: '',
};

function buildStatsUrl(f: StatsFilters): string {
  const params = new URLSearchParams();
  if (f.startDate) params.set('startDate', new Date(f.startDate).toISOString());
  if (f.endDate) params.set('endDate', new Date(f.endDate).toISOString());
  if (f.neighborhoodId) params.set('neighborhoodId', f.neighborhoodId);
  if (f.storeId) params.set('storeId', f.storeId);
  if (f.courierId) params.set('courierId', f.courierId);

  const qs = params.toString();
  return qs ? `/admin/stats?${qs}` : '/admin/stats';
}

/**
 * Admin panel ma'lumotlari va amallari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Server holati — react-query, UI holati — useState
 *
 *  Ilgari hammasi qo'lda edi: har ro'yxat uchun `useState`, bitta
 *  `load()` funksiyasi, har amaldan keyin qo'lda `await load()`,
 *  yuklanish va xato uchun alohida bayroqlar.
 *
 *  Bu ishlagan, lekin har bir yangi amal "ma'lumotni qayta yuklashni
 *  UNUTMASLIK" ni talab qilardi. Bitta joyda unutilsa, ekranda eski
 *  ma'lumot qolib ketardi va buni faqat foydalanuvchi sezardi.
 *
 *  react-query'da bu teskari: mutatsiya tugagach `invalidateQueries`
 *  chaqiriladi va tegishli so'rovlar O'ZI qayta yuklanadi. Keshlash,
 *  parallel so'rovlarni birlashtirish, yuklanish va xato holati ham
 *  kutubxonada.
 *
 *  MODAL va FORMA holati bu yerda QOLADI — ular server holati emas.
 *  react-query serverdagi ma'lumot uchun; "qaysi oyna ochiq" esa
 *  faqat brauzerda mavjud.
 * ══════════════════════════════════════════════════════════════════════
 */
export function useAdminData(params: {
  fetchApi: FetchApi;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  /** Yangi do'kon/kuryer sukut bo'yicha adminning mahallasiga tegishli. */
  defaultNeighborhoodId: string | null | undefined;
  /** Xatoni umumiy holatga uzatadi — banner bitta joyda ko'rsatiladi. */
  onError: (message: string) => void;
}) {
  const { fetchApi, isAdmin, isSuperAdmin, defaultNeighborhoodId, onError } = params;
  const queryClient = useQueryClient();

  // ── UI holati (server holati EMAS) ────────────────────────────────
  const [adminTab, setAdminTab] = useState<AdminTabType>('dashboard');
  const [globalTab, setGlobalTab] = useState<GlobalTabType>('stats');

  /**
   * Filtrlar ikki nusxada.
   *
   * `filters` — maydonlarga bog'langan qoralama. `appliedFilters` esa
   * so'rov kalitida va faqat "Filtrni qo'llash" bosilganda yangilanadi.
   *
   * Nega shunday: qoralama to'g'ridan-to'g'ri kalitda bo'lsa, sana
   * terayotgan admin har bosishida so'rov jo'natardi. `/admin/stats`
   * esa butun tizim bo'yicha agregatsiya — qimmat so'rov.
   */
  const [filters, setFilters] = useState<StatsFilters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<StatsFilters>(EMPTY_FILTERS);

  const [neighborhoodModalOpen, setNeighborhoodModalOpen] = useState(false);
  const [editingNeighborhood, setEditingNeighborhood] = useState<Neighborhood | null>(null);
  const [neighborhoodForm, setNeighborhoodForm] = useState<NeighborhoodForm>({ name: '', region: '', centerLat: '', centerLng: '', radiusMeters: 5000 });
  const [superAdminModalOpen, setSuperAdminModalOpen] = useState(false);
  const [superAdminForm, setSuperAdminForm] = useState<SuperAdminForm>({ userId: '', neighborhoodId: '' });

  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<AdminStore | null>(null);
  const [storeForm, setStoreForm] = useState<StoreForm>({ name: '', category: '', address: '', phoneNumber: '', neighborhoodId: '' });
  const [courierModalOpen, setCourierModalOpen] = useState(false);
  const [editingCourier, setEditingCourier] = useState<AdminCourier | null>(null);
  const [courierForm, setCourierForm] = useState<CourierForm>({ fullName: '', vehicleType: '', phoneNumber: '', neighborhoodId: '' });
  const [adminBalanceModalOpen, setAdminBalanceModalOpen] = useState(false);
  const [adminBalanceTarget, setAdminBalanceTarget] = useState<BalanceTarget | null>(null);
  const [adminBalanceForm, setAdminBalanceForm] = useState<BalanceForm>({ amount: '', type: 'ADMIN_ADJUSTMENT', direction: 'CREDIT', note: '' });
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);

  // ── Server holati ─────────────────────────────────────────────────
  //
  // Har jadval O'Z so'roviga ega: o'z sahifasi, qidiruvi va filtri
  // bilan. Ilgari beshta endpoint bitta so'rovga birlashtirilgan edi
  // va hammasi birdan yuklanardi — bu sahifalashni imkonsiz qilardi,
  // chunki bitta so'rovda beshta turli sahifa bo'lolmaydi.

  const stores = useTableQuery<AdminStore>({
    key: 'stores',
    enabled: isSuperAdmin,
    fetchPage: (qs) => fetchApi(`/admin/stores?${qs}`),
  });

  const couriers = useTableQuery<AdminCourier>({
    key: 'couriers',
    enabled: isSuperAdmin,
    fetchPage: (qs) => fetchApi(`/admin/couriers?${qs}`),
  });

  const orders = useTableQuery<AdminOrder>({
    key: 'orders',
    enabled: isSuperAdmin,
    fetchPage: (qs) => fetchApi(`/admin/orders?${qs}`),
  });

  const userRoles = useTableQuery<AdminUserRole>({
    key: 'user-roles',
    enabled: isSuperAdmin,
    fetchPage: (qs) => fetchApi(`/admin/users?${qs}`),
  });

  const neighborhoods = useTableQuery<Neighborhood>({
    key: 'neighborhoods',
    enabled: isAdmin,
    fetchPage: (qs) => fetchApi(`/admin/neighborhoods?${qs}`),
  });

  const allUsers = useTableQuery<GlobalUser>({
    key: 'all-users',
    enabled: isAdmin,
    fetchPage: (qs) => fetchApi(`/admin/users/all?${qs}`),
  });

  /**
   * Statistika — jadval emas, shuning uchun `useTableQuery` mos
   * kelmaydi. `appliedFilters` kalitda: u faqat "Filtrni qo'llash"
   * bosilganda o'zgaradi.
   */
  const statsQuery = useQuery({
    queryKey: ['admin', 'stats', appliedFilters],
    enabled: isAdmin,
    queryFn: async () => {
      const res = await fetchApi(buildStatsUrl(appliedFilters));
      return (res.data ?? null) as GlobalStats | null;
    },
  });

  /** Tariflar — ikkala rol uchun ham bitta endpoint, qamrovi `auth` dan. */
  const settingsQuery = useQuery({
    queryKey: ['admin', 'settings'],
    enabled: isAdmin || isSuperAdmin,
    queryFn: async () => {
      const res = await fetchApi('/admin/settings');
      return (res.data ?? null) as AdminSettings | null;
    },
  });

  /**
   * Mahallalar ro'yxati — TANLASH uchun (super admin tayinlash
   * oynasidagi ochiluvchi ro'yxat).
   *
   * Jadvaldagidan alohida: u sahifalangan va qidiruv bilan
   * cheklangan bo'lishi mumkin, bu yerda esa to'liq ro'yxat kerak.
   */
  const neighborhoodOptionsQuery = useQuery({
    queryKey: ['admin', 'neighborhood-options'],
    enabled: isAdmin,
    queryFn: async () => {
      const res = await fetchApi('/admin/neighborhoods?limit=100');
      return (res.data ?? []) as Neighborhood[];
    },
  });

  // So'rov xatosi umumiy bannerga uzatiladi.
  const queryError = statsQuery.error ?? settingsQuery.error;
  useEffect(() => {
    if (queryError) onError(queryError instanceof Error ? queryError.message : String(queryError));
  }, [queryError]);

  const serverSettings = settingsQuery.data;

  /**
   * Sozlamalar formasi — qoralama nusxa.
   *
   * Bu maydonlar tahrirlanadi, ya'ni ular ayni paytda ham server
   * ma'lumoti, ham forma holati. react-query kesh'idagi obyektni
   * to'g'ridan-to'g'ri o'zgartirish mumkin emas (u faqat o'qish
   * uchun), shuning uchun nusxa olinadi.
   */
  const [settingsDraft, setSettingsDraft] = useState<AdminSettings | null>(null);

  useEffect(() => {
    if (serverSettings) setSettingsDraft(serverSettings);
  }, [serverSettings]);

  /** Har qanday o'zgartirishdan keyin tegishli so'rovlarni yangilaydi. */
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });

  const reportError = (err: unknown) => {
    onError(err instanceof Error ? err.message : 'Amal bajarilmadi');
  };

  /**
   * Mutatsiya muvaffaqiyatli tugadi: xato bannerini tozalab, kesh'ni
   * yangilaydi. Ba'zi mutatsiyalar bundan tashqari oynani ham yopadi.
   */
  const settle = (extra?: () => void) => () => {
    extra?.();
    onError('');
    return refresh();
  };

  // ── Mutatsiyalar: global admin ────────────────────────────────────

  const neighborhoodMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: neighborhoodForm.name,
        region: neighborhoodForm.region,
        centerLat: neighborhoodForm.centerLat || undefined,
        centerLng: neighborhoodForm.centerLng || undefined,
        radiusMeters: Number(neighborhoodForm.radiusMeters),
      };

      if (editingNeighborhood) {
        await fetchApi(`/admin/neighborhoods/${editingNeighborhood.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
      } else {
        await fetchApi('/admin/neighborhoods', { method: 'POST', body: JSON.stringify(body) });
      }
    },
    onError: reportError,
    onSuccess: settle(() => {
      setNeighborhoodModalOpen(false);
      setEditingNeighborhood(null);
    }),
  });

  const addSuperAdminMutation = useMutation({
    mutationFn: async () => {
      await fetchApi('/admin/super-admins', {
        method: 'POST',
        // Mavjud foydalanuvchini ko'tarish rejimi. Backend'da
        // login/parol bilan YANGI hisob yaratish ham bor
        // (`mode: 'new'`), lekin unga forma hali qo'shilmagan.
        body: JSON.stringify({ mode: 'existing', ...superAdminForm }),
      });
    },
    onError: reportError,
    onSuccess: settle(() => setSuperAdminModalOpen(false)),
  });

  const removeSuperAdminMutation = useMutation({
    mutationFn: async (userRoleId: string) => {
      await fetchApi(`/admin/super-admins/${userRoleId}`, { method: 'DELETE' });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  // ── Mutatsiyalar: super admin ─────────────────────────────────────

  const storeMutation = useMutation({
    mutationFn: async () => {
      if (editingStore) {
        await fetchApi(`/admin/stores/${editingStore.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: storeForm.name,
            category: storeForm.category,
            address: storeForm.address,
            phoneNumber: storeForm.phoneNumber,
          }),
        });
      } else {
        await fetchApi('/admin/stores', {
          method: 'POST',
          body: JSON.stringify({
            ...storeForm,
            neighborhoodId: storeForm.neighborhoodId || defaultNeighborhoodId,
          }),
        });
      }
    },
    onError: reportError,
    onSuccess: settle(() => {
      setStoreModalOpen(false);
      setEditingStore(null);
    }),
  });

  const toggleStoreStatusMutation = useMutation({
    mutationFn: async (vars: { storeId: string; currentStatus: string }) => {
      // Do'kon uchun qarama-qarshi holat INACTIVE, SUSPENDED emas —
      // `StoreStatus` enum'ida faqat shu ikkitasi bor.
      await fetchApi(`/admin/stores/${vars.storeId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: vars.currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
        }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const courierMutation = useMutation({
    mutationFn: async () => {
      if (editingCourier) {
        await fetchApi(`/admin/couriers/${editingCourier.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: courierForm.fullName,
            vehicleType: courierForm.vehicleType,
            phoneNumber: courierForm.phoneNumber,
          }),
        });
      } else {
        await fetchApi('/admin/couriers', {
          method: 'POST',
          body: JSON.stringify({
            ...courierForm,
            neighborhoodId: courierForm.neighborhoodId || defaultNeighborhoodId,
          }),
        });
      }
    },
    onError: reportError,
    onSuccess: settle(() => {
      setCourierModalOpen(false);
      setEditingCourier(null);
    }),
  });

  const toggleCourierStatusMutation = useMutation({
    mutationFn: async (vars: { courierId: string; currentStatus: string }) => {
      // Kuryer uchun ham INACTIVE — `CourierStatus` enum'i bo'yicha.
      await fetchApi(`/admin/couriers/${vars.courierId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: vars.currentStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
        }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const adjustBalanceMutation = useMutation({
    mutationFn: async () => {
      if (!adminBalanceTarget) return;
      await fetchApi(`/balances/${adminBalanceTarget.balanceId}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          amount: adminBalanceForm.amount,
          type: adminBalanceForm.type,
          direction: adminBalanceForm.direction,
          note: adminBalanceForm.note || 'Admin adjustment',
        }),
      });
    },
    onError: reportError,
    onSuccess: settle(() => {
      setAdminBalanceModalOpen(false);
      setAdminBalanceTarget(null);
    }),
  });

  const inviteCodeMutation = useMutation({
    mutationFn: async (vars: { targetId: string; type: 'STORE_OWNER' | 'COURIER' }) => {
      const body =
        vars.type === 'STORE_OWNER'
          ? { type: vars.type, storeId: vars.targetId }
          : { type: vars.type, courierId: vars.targetId };

      const res = await fetchApi('/invite-codes', { method: 'POST', body: JSON.stringify(body) });
      return res.data as CreatedInvite;
    },
    onError: reportError,
    onSuccess: (invite) => {
      // Kod BIR MARTA qaytadi — darhol oynada ko'rsatiladi.
      // Kesh yangilanmaydi: taklif kodi ro'yxatlarga tegmaydi.
      setCreatedInvite(invite);
      setInviteModalOpen(true);
      onError('');
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: async () => {
      if (!settingsDraft) return;
      await fetchApi('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          commissionStoreAmount: settingsDraft.commissionStoreAmount,
          commissionCourierAmount: settingsDraft.commissionCourierAmount,
          orderConfirmTimeoutMinutes: settingsDraft.orderConfirmTimeoutMinutes,
        }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const cancelOrderMutation = useMutation({
    mutationFn: async (vars: { orderId: string; reason: string }) => {
      await fetchApi(`/admin/orders/${vars.orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: vars.reason }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const toggleUserRoleStatusMutation = useMutation({
    mutationFn: async (vars: { roleId: string; currentStatus: string }) => {
      await fetchApi(`/admin/users/roles/${vars.roleId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: vars.currentStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
        }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  /** Istalgan mutatsiya ishlayaptimi — tugmalarni bloklash uchun. */
  const actionLoading = [
    neighborhoodMutation,
    addSuperAdminMutation,
    removeSuperAdminMutation,
    storeMutation,
    toggleStoreStatusMutation,
    courierMutation,
    toggleCourierStatusMutation,
    adjustBalanceMutation,
    inviteCodeMutation,
    updateSettingsMutation,
    cancelOrderMutation,
    toggleUserRoleStatusMutation,
  ].some((m) => m.isPending);

  return {
    // ── Jadvallar ───────────────────────────────────────────────────
    //
    // Har biri o'z sahifasi, qidiruvi va filtri bilan.
    // `rows` — joriy sahifa, `total` — serverdagi umumiy son.
    stores,
    couriers,
    orders,
    userRoles,
    neighborhoods,
    allUsers,

    // ── Jadval bo'lmagan ma'lumot ───────────────────────────────────
    globalStats: statsQuery.data ?? null,
    /** Ochiluvchi ro'yxatlar uchun to'liq mahalla ro'yxati. */
    neighborhoodOptions: neighborhoodOptionsQuery.data ?? [],

    adminSettings: settingsDraft,
    setAdminSettings: setSettingsDraft,

    /**
     * Birinchi yuklash.
     *
     * Faqat sozlamalar so'roviga qaraydi: jadvallar o'z yuklanish
     * holatini `Table` ning `loading` propi orqali ko'rsatadi va
     * butun ekranni bloklash shart emas.
     */
    initialLoading: settingsQuery.isLoading,
    actionLoading,

    // ── Navigatsiya ─────────────────────────────────────────────────
    adminTab,
    setAdminTab,
    globalTab,
    setGlobalTab,

    // ── Filtrlar ────────────────────────────────────────────────────
    filterStartDate: filters.startDate,
    setFilterStartDate: (v: string) => setFilters((f) => ({ ...f, startDate: v })),
    filterEndDate: filters.endDate,
    setFilterEndDate: (v: string) => setFilters((f) => ({ ...f, endDate: v })),
    filterNeighborhoodId: filters.neighborhoodId,
    setFilterNeighborhoodId: (v: string) => setFilters((f) => ({ ...f, neighborhoodId: v })),
    filterStoreId: filters.storeId,
    setFilterStoreId: (v: string) => setFilters((f) => ({ ...f, storeId: v })),
    filterCourierId: filters.courierId,
    setFilterCourierId: (v: string) => setFilters((f) => ({ ...f, courierId: v })),

    // ── Modallar ────────────────────────────────────────────────────
    neighborhoodModalOpen, setNeighborhoodModalOpen,
    editingNeighborhood, setEditingNeighborhood, neighborhoodForm, setNeighborhoodForm,
    superAdminModalOpen, setSuperAdminModalOpen, superAdminForm, setSuperAdminForm,
    storeModalOpen, setStoreModalOpen, editingStore, setEditingStore,
    storeForm, setStoreForm,
    courierModalOpen, setCourierModalOpen, editingCourier, setEditingCourier,
    courierForm, setCourierForm,
    adminBalanceModalOpen, setAdminBalanceModalOpen,
    adminBalanceTarget, setAdminBalanceTarget, adminBalanceForm, setAdminBalanceForm,
    inviteModalOpen, setInviteModalOpen, createdInvite,

    // ── Amallar ─────────────────────────────────────────────────────
    //
    // Tashqi shakl o'zgarmadi: panellar avvalgidek `handle*` chaqiradi.
    // Ichkarida esa mutatsiya ishlaydi va muvaffaqiyatda kesh o'zi
    // yangilanadi — endi hech kim qayta yuklashni unutolmaydi.

    /** "Filtrni qo'llash" — qoralama filtrlarni so'rov kalitiga ko'chiradi. */
    loadAdminData: () => setAppliedFilters(filters),

    /**
     * Ma'lumotni majburan yangilaydi.
     *
     * Real-time hodisalar uchun: server tomonda nimadir o'zgardi va
     * ekrandagi ro'yxat eskirdi. react-query o'zi qayta so'raydi va
     * bir vaqtda kelgan bir nechta hodisani birlashtiradi.
     */
    refresh,

    handleCreateOrUpdateNeighborhood: (e: React.FormEvent) => {
      e.preventDefault();
      neighborhoodMutation.mutate();
    },
    handleAddSuperAdmin: (e: React.FormEvent) => {
      e.preventDefault();
      addSuperAdminMutation.mutate();
    },
    handleRemoveSuperAdmin: (userRoleId: string) => {
      if (!confirm('Haqiqatan ham ushbu foydalanuvchidan Super Admin huquqini olmoqchimisiz?')) return;
      removeSuperAdminMutation.mutate(userRoleId);
    },
    handleAdminCreateOrUpdateStore: (e: React.FormEvent) => {
      e.preventDefault();
      storeMutation.mutate();
    },
    handleAdminToggleStoreStatus: (storeId: string, currentStatus: string) =>
      toggleStoreStatusMutation.mutate({ storeId, currentStatus }),
    handleAdminCreateOrUpdateCourier: (e: React.FormEvent) => {
      e.preventDefault();
      courierMutation.mutate();
    },
    handleAdminToggleCourierStatus: (courierId: string, currentStatus: string) =>
      toggleCourierStatusMutation.mutate({ courierId, currentStatus }),
    handleAdminAdjustBalance: (e: React.FormEvent) => {
      e.preventDefault();
      adjustBalanceMutation.mutate();
    },
    handleAdminCreateInviteCode: (targetId: string, type: 'STORE_OWNER' | 'COURIER') =>
      inviteCodeMutation.mutate({ targetId, type }),
    handleAdminUpdateSettings: (e: React.FormEvent) => {
      e.preventDefault();
      updateSettingsMutation.mutate();
    },
    handleAdminCancelOrder: (orderId: string, reason: string) =>
      cancelOrderMutation.mutate({ orderId, reason }),
    handleAdminToggleUserRoleStatus: (roleId: string, currentStatus: string) =>
      toggleUserRoleStatusMutation.mutate({ roleId, currentStatus }),
  };
}
