import { useEffect, useState } from 'react';
import type React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { useTableQuery } from './useTableQuery';
import { isConflictError } from './api-error';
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
export interface StatsFilters {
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

/**
 * Filtrlardan so'rov satri.
 *
 * `/admin/stats` va `/admin/analytics` AYNAN shu satrni oladi. Ikkalasi
 * bitta ekranda yonma-yon turadi — filtrni faqat bittasiga bersak,
 * admin bir sahifada ikki xil davrning raqamlarini ko'rardi va buni
 * sezmasdi ham.
 */
export function buildStatsQuery(f: StatsFilters): string {
  const params = new URLSearchParams();
  if (f.startDate) params.set('startDate', new Date(f.startDate).toISOString());
  if (f.endDate) params.set('endDate', new Date(f.endDate).toISOString());
  if (f.neighborhoodId) params.set('neighborhoodId', f.neighborhoodId);
  if (f.storeId) params.set('storeId', f.storeId);
  if (f.courierId) params.set('courierId', f.courierId);

  return params.toString();
}

function buildStatsUrl(f: StatsFilters): string {
  const qs = buildStatsQuery(f);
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
  /**
   * Ochiq bo'lim (URL'dan olingan menyu kaliti).
   *
   * ══════════════════════════════════════════════════════════════════
   *  So'rovlar SHU QIYMAT bilan cheklanadi
   *
   *  Ilgari `enabled` faqat ROLGA bog'liq edi, ya'ni panel ochilishi
   *  bilan o'sha rolning BARCHA endpoint'lari birdan chaqirilardi —
   *  super admin uchun beshta, global admin uchun ham beshta. Ochilgan
   *  bo'limga esa ulardan bittasi kerak, qolgani behuda kutish va
   *  serverga ortiqcha yuk edi.
   *
   *  Bundan tashqari har mutatsiya va har realtime hodisadan keyin
   *  `invalidateQueries(['admin'])` chaqiriladi. react-query faqat
   *  FAOL (enabled) so'rovlarni darhol qayta yuklaydi, shuning uchun
   *  bo'lim bo'yicha cheklash bu yerda ham ortiqcha trafikni kesadi.
   * ══════════════════════════════════════════════════════════════════
   */
  activeTab: string;
  /** Yangi do'kon/kuryer sukut bo'yicha adminning mahallasiga tegishli. */
  defaultNeighborhoodId: string | null | undefined;
  /** Xatoni umumiy holatga uzatadi — banner bitta joyda ko'rsatiladi. */
  onError: (message: string) => void;
}) {
  const { fetchApi, isAdmin, isSuperAdmin, activeTab, defaultNeighborhoodId, onError } = params;

  /** Shu bo'lim ochiqmi? */
  const on = (...tabs: string[]) => tabs.includes(activeTab);

  /**
   * Tasdiqlash oynasi va bildirishnomalar.
   *
   * ══════════════════════════════════════════════════════════════════
   *  STATIK `Modal.confirm()` ISHLATIB BO'LMAYDI
   *
   *  Loyihada React 19 va antd 5 birga ishlatiladi. Bu juftlikda
   *  antd'ning statik metodlari (`Modal.confirm`, `message.error`)
   *  JIMGINA ISHLAMAYDI — oyna DOM'ga umuman qo'shilmaydi, faqat
   *  konsolga ogohlantirish chiqadi:
   *
   *    [antd: compatible] antd v5 support React is 16 ~ 18
   *
   *  Aynan shu sababli "mahallani o'chirish" tugmasi ishlamay
   *  qolgan edi: tasdiqlash oynasi chiqmagach, `onOk` hech qachon
   *  chaqirilmasdi va so'rov ham yuborilmasdi. Backend butunlay
   *  sog'lom edi.
   *
   *  `App.useApp()` esa React kontekstidan foydalanadi — ishlaydi va
   *  ustiga `ConfigProvider` mavzusini ham to'g'ri oladi.
   * ══════════════════════════════════════════════════════════════════
   */
  const { modal, notification } = AntApp.useApp();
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
  const [neighborhoodForm, setNeighborhoodForm] = useState<NeighborhoodForm>({ name: '', region: '' });
  const [superAdminModalOpen, setSuperAdminModalOpen] = useState(false);
  /** `null` — yangi hisob yaratilyapti. Aks holda tahrirlanayotgan qator. */
  const [editingSuperAdmin, setEditingSuperAdmin] = useState<GlobalUser | null>(null);
  const [superAdminForm, setSuperAdminForm] = useState<SuperAdminForm>({
    firstName: '',
    lastName: '',
    username: '',
    password: '',
    neighborhoodId: '',
  });

  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<AdminStore | null>(null);
  const [storeForm, setStoreForm] = useState<StoreForm>({ name: '', category: '', address: '', phoneNumber: '', neighborhoodId: '', commissionAmount: '' });
  /** Tanlangan rasm — do'kon yaratilgan/yangilangandan KEYIN yuklanadi (§storeMutation). */
  const [storeImageFile, setStoreImageFile] = useState<File | null>(null);
  const [courierModalOpen, setCourierModalOpen] = useState(false);
  const [editingCourier, setEditingCourier] = useState<AdminCourier | null>(null);
  const [courierForm, setCourierForm] = useState<CourierForm>({ fullName: '', vehicleType: '', phoneNumber: '', neighborhoodId: '' });
  const [adminBalanceModalOpen, setAdminBalanceModalOpen] = useState(false);
  const [adminBalanceTarget, setAdminBalanceTarget] = useState<BalanceTarget | null>(null);
  const [adminBalanceForm, setAdminBalanceForm] = useState<BalanceForm>({ amount: '', direction: 'CREDIT', note: '' });
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInvite | null>(null);

  // ── Server holati ─────────────────────────────────────────────────
  //
  // Har jadval O'Z so'roviga ega: o'z sahifasi, qidiruvi va filtri
  // bilan. Ilgari beshta endpoint bitta so'rovga birlashtirilgan edi
  // va hammasi birdan yuklanardi — bu sahifalashni imkonsiz qilardi,
  // chunki bitta so'rovda beshta turli sahifa bo'lolmaydi.
  //
  // `enabled` da rol VA ochiq bo'lim — ikkalasi ham shart.

  // Dashboard uchta sonni ko'rsatadi (do'kon/kuryer/buyurtma), shuning
  // uchun u yerda ham shu uchta so'rov kerak. Yon foydasi: o'sha
  // bo'limlarga o'tilganda ro'yxat kesh'da tayyor turadi.
  const stores = useTableQuery<AdminStore>({
    key: 'stores',
    enabled: isSuperAdmin && on('dashboard', 'stores'),
    fetchPage: (qs) => fetchApi(`/admin/stores?${qs}`),
  });

  const couriers = useTableQuery<AdminCourier>({
    key: 'couriers',
    enabled: isSuperAdmin && on('dashboard', 'couriers'),
    fetchPage: (qs) => fetchApi(`/admin/couriers?${qs}`),
  });

  const orders = useTableQuery<AdminOrder>({
    key: 'orders',
    enabled: isSuperAdmin && on('dashboard', 'orders'),
    fetchPage: (qs) => fetchApi(`/admin/orders?${qs}`),
  });

  const userRoles = useTableQuery<AdminUserRole>({
    key: 'user-roles',
    enabled: isSuperAdmin && on('users'),
    fetchPage: (qs) => fetchApi(`/admin/users?${qs}`),
  });

  const neighborhoods = useTableQuery<Neighborhood>({
    key: 'neighborhoods',
    enabled: isAdmin && on('neighborhoods'),
    fetchPage: (qs) => fetchApi(`/admin/neighborhoods?${qs}`),
  });

  const allUsers = useTableQuery<GlobalUser>({
    key: 'all-users',
    enabled: isAdmin && on('users'),
    fetchPage: (qs) => fetchApi(`/admin/users/all?${qs}`),
  });

  // Super adminlar — AYNI endpoint, lekin `role=SUPER_ADMIN` filtri bilan.
  //
  // Ilgari bu ham `allUsers` edi va SUPER_ADMIN'lar frontend'da
  // filtrlanardi. Natijada sahifalash BARCHA foydalanuvchilar bo'yicha
  // hisoblanib, 10 kishilik sahifadan atigi bir nechta super admin
  // ko'rinardi ("1–10 / jami 12", lekin jadvalda 1 qator). Rol filtri
  // serverga o'tkazilgach, sahifalash faqat super adminlar bo'yicha
  // to'g'ri hisoblanadi.
  const superAdmins = useTableQuery<GlobalUser>({
    key: 'super-admins',
    enabled: isAdmin && on('super-admins'),
    fetchPage: (qs) => fetchApi(`/admin/users/all?${qs}`),
    initialFilters: { role: 'SUPER_ADMIN' },
  });

  /**
   * Statistika — jadval emas, shuning uchun `useTableQuery` mos
   * kelmaydi. `appliedFilters` kalitda: u faqat "Filtrni qo'llash"
   * bosilganda o'zgaradi.
   */
  const statsQuery = useQuery({
    // Super admin ham dashboard'da statistikani ko'radi — server so'rovni
    // uning mahallasiga majburan cheklaydi (qarang: admin-global.routes.ts).
    queryKey: ['admin', 'stats', appliedFilters],
    enabled: (isAdmin || isSuperAdmin) && on('dashboard'),
    queryFn: async () => {
      const res = await fetchApi(buildStatsUrl(appliedFilters));
      return (res.data ?? null) as GlobalStats | null;
    },
  });

  /** Tariflar — ikkala rol uchun ham bitta endpoint, qamrovi `auth` dan. */
  const settingsQuery = useQuery({
    queryKey: ['admin', 'settings'],
    enabled: (isAdmin || isSuperAdmin) && on('settings'),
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
   *
   * Ikki joyda kerak: dashboard'dagi statistika filtri va super admin
   * tayinlash oynasi. Boshqa bo'limlarda so'ralmaydi.
   */
  const neighborhoodOptionsQuery = useQuery({
    queryKey: ['admin', 'neighborhood-options'],
    enabled: isAdmin && on('dashboard', 'super-admins'),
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
    const message = err instanceof Error ? err.message : 'Amal bajarilmadi';

    // Banner umumiy holat uchun. Lekin forma modallari ochiq turganda
    // banner ular ORTIDA qolib ko'rinmaydi — shuning uchun xato ayni
    // paytda toast bo'lib ham chiqadi va modal ustida turadi. `pre-line`
    // — bir nechta maydon xatosi alohida qatorlarda ko'rinsin.
    onError(message);
    notification.error({
      message: 'Xatolik',
      description: message,
      placement: 'topRight',
      // `pre-line` — bir nechta maydon xatosi alohida qatorlarda ko'rinsin
      // (`extractApiError` ularni "\n" bilan birlashtiradi).
      style: { whiteSpace: 'pre-line' },
    });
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

  const deleteNeighborhoodMutation = useMutation({
    mutationFn: async (vars: { id: string; force?: boolean }) => {
      const url = vars.force
        ? `/admin/neighborhoods/${vars.id}?force=true`
        : `/admin/neighborhoods/${vars.id}`;
      await fetchApi(url, { method: 'DELETE' });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const toggleNeighborhoodActiveMutation = useMutation({
    mutationFn: async (vars: { id: string; isActive: boolean }) => {
      await fetchApi(`/admin/neighborhoods/${vars.id}/active`, {
        method: 'POST',
        body: JSON.stringify({ isActive: vars.isActive }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const superAdminMutation = useMutation({
    mutationFn: async () => {
      if (editingSuperAdmin?.role) {
        // Tahrirlash: `UserRole.id` bo'yicha. Parol bo'sh bo'lsa
        // umuman yuborilmaydi — server uni tegmaydi.
        await fetchApi(`/admin/super-admins/${editingSuperAdmin.role.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            firstName: superAdminForm.firstName,
            lastName: superAdminForm.lastName || '',
            username: superAdminForm.username,
            neighborhoodId: superAdminForm.neighborhoodId,
            ...(superAdminForm.password ? { password: superAdminForm.password } : {}),
          }),
        });
        return;
      }

      await fetchApi('/admin/super-admins', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'new',
          neighborhoodId: superAdminForm.neighborhoodId,
          username: superAdminForm.username,
          password: superAdminForm.password,
          firstName: superAdminForm.firstName,
          lastName: superAdminForm.lastName || undefined,
        }),
      });
    },
    onError: reportError,
    onSuccess: settle(() => {
      setSuperAdminModalOpen(false);
      setEditingSuperAdmin(null);
    }),
  });

  const removeSuperAdminMutation = useMutation({
    mutationFn: async (userRoleId: string) => {
      await fetchApi(`/admin/super-admins/${userRoleId}`, { method: 'DELETE' });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  // ── Mutatsiyalar: super admin ─────────────────────────────────────

  /*
    Bo'sh telefon serverga `undefined` bo'lib ketishi SHART.

    Server sxemasi `phoneNumberSchema.optional()` — ya'ni maydon
    berilmasa o'tadi, lekin BO'SH SATR berilsa validatsiyadan
    yiqiladi ("+998 bilan boshlanishi kerak"). Telefon esa
    do'kon va kuryerda ixtiyoriy.
  */
  const optionalPhone = (value: string) => value.trim() || undefined;

  /*
    Bo'sh komissiya `null` bo'lib ketadi — bu "alohida tarif yo'q"
    degani va do'kon mahalla komissiyasiga qaytadi. `undefined` emas:
    JSON'da undefined maydon umuman yuborilmaydi va o'shanda ham
    server uni `null` deb qabul qiladi, lekin niyat aniq ko'rinsin.
  */
  const optionalCommission = (value: string) => value.trim() || null;

  const storeMutation = useMutation({
    mutationFn: async () => {
      let storeId: string;

      if (editingStore) {
        await fetchApi(`/admin/stores/${editingStore.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: storeForm.name,
            category: storeForm.category,
            address: storeForm.address,
            phoneNumber: optionalPhone(storeForm.phoneNumber),
            commissionAmount: optionalCommission(storeForm.commissionAmount),
          }),
        });
        storeId = editingStore.id;
      } else {
        const created = await fetchApi('/admin/stores', {
          method: 'POST',
          body: JSON.stringify({
            ...storeForm,
            phoneNumber: optionalPhone(storeForm.phoneNumber),
            commissionAmount: optionalCommission(storeForm.commissionAmount),
            neighborhoodId: storeForm.neighborhoodId || defaultNeighborhoodId,
          }),
        });
        storeId = created.data.id;
      }

      // Rasm ALOHIDA endpoint'ga yuklanadi — u do'kon ID'sini talab
      // qiladi, shuning uchun bu qadam do'kon yaratilgandan/
      // yangilangandan KEYIN keladi.
      if (storeImageFile) {
        const formData = new FormData();
        formData.append('image', storeImageFile);
        await fetchApi(`/admin/stores/${storeId}/image`, {
          method: 'POST',
          body: formData,
        });
      }
    },
    onError: reportError,
    onSuccess: settle(() => {
      setStoreModalOpen(false);
      setEditingStore(null);
      setStoreImageFile(null);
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
            phoneNumber: optionalPhone(courierForm.phoneNumber),
          }),
        });
      } else {
        await fetchApi('/admin/couriers', {
          method: 'POST',
          body: JSON.stringify({
            ...courierForm,
            phoneNumber: optionalPhone(courierForm.phoneNumber),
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
          // Qo'lda tuzatish har doim ADMIN_ADJUSTMENT — tur endi UI'da
          // tanlanmaydi (ORDER_FEE/COMMISSION kabi turlar faqat tizimniki).
          type: 'ADMIN_ADJUSTMENT',
          direction: adminBalanceForm.direction,
          // Izoh bo'sh bo'lsa — hech narsa yubormaymiz. Zaxira matn
          // ilovada tranzaksiya sarlavhasi ostida takror bo'lib chiqardi.
          note: adminBalanceForm.note || undefined,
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
          orderDeliveryFee: settingsDraft.orderDeliveryFee,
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

  const revertUserRoleMutation = useMutation({
    mutationFn: async (roleId: string) => {
      await fetchApi(`/admin/users/roles/${roleId}/revert-to-customer`, {
        method: 'POST',
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const toggleUserBlockMutation = useMutation({
    mutationFn: async (vars: { userId: string; isBlocked: boolean }) => {
      await fetchApi(`/admin/users/${vars.userId}/block`, {
        method: 'POST',
        body: JSON.stringify({ isBlocked: vars.isBlocked }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async (vars: { userId: string; password: string }) => {
      await fetchApi(`/admin/users/${vars.userId}/password`, {
        method: 'POST',
        body: JSON.stringify({ password: vars.password }),
      });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (vars: { userId: string; force?: boolean }) => {
      const url = vars.force ? `/admin/users/${vars.userId}?force=true` : `/admin/users/${vars.userId}`;
      await fetchApi(url, { method: 'DELETE' });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const deleteStoreMutation = useMutation({
    mutationFn: async (vars: { id: string; force?: boolean }) => {
      const url = vars.force ? `/admin/stores/${vars.id}?force=true` : `/admin/stores/${vars.id}`;
      await fetchApi(url, { method: 'DELETE' });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  const deleteCourierMutation = useMutation({
    mutationFn: async (vars: { id: string; force?: boolean }) => {
      const url = vars.force ? `/admin/couriers/${vars.id}?force=true` : `/admin/couriers/${vars.id}`;
      await fetchApi(url, { method: 'DELETE' });
    },
    onError: reportError,
    onSuccess: settle(),
  });

  /** Istalgan mutatsiya ishlayaptimi — tugmalarni bloklash uchun. */
  const actionLoading = [
    neighborhoodMutation,
    deleteNeighborhoodMutation,
    toggleNeighborhoodActiveMutation,
    superAdminMutation,
    removeSuperAdminMutation,
    storeMutation,
    toggleStoreStatusMutation,
    deleteStoreMutation,
    courierMutation,
    toggleCourierStatusMutation,
    deleteCourierMutation,
    adjustBalanceMutation,
    inviteCodeMutation,
    updateSettingsMutation,
    cancelOrderMutation,
    toggleUserRoleStatusMutation,
    revertUserRoleMutation,
    toggleUserBlockMutation,
    resetPasswordMutation,
    deleteUserMutation,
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
    superAdmins,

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
    /**
     * QO'LLANGAN filtrlar — qoralama emas.
     *
     * Analitika bloki shu bilan yuklanadi, ya'ni u `StatsTab` bilan
     * bir xil davrni ko'rsatadi. Qoralamani bersak, admin sana
     * terayotganda pastki blok har bosishda qayta yuklanardi.
     */
    appliedStatsFilters: appliedFilters,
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
    editingSuperAdmin, setEditingSuperAdmin,
    storeModalOpen, setStoreModalOpen, editingStore, setEditingStore,
    storeForm, setStoreForm,
    storeImageFile, setStoreImageFile,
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
    handleDeleteNeighborhood: (id: string) => {
      modal.confirm({
        title: 'Mahallani o\'chirish',
        content: 'Haqiqatan ham ushbu mahallani o\'chirmoqchimisiz?',
        okText: 'Ha, o\'chirish',
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await deleteNeighborhoodMutation.mutateAsync({ id, force: false });
          } catch (err: any) {
            // Bog'langan ma'lumot bor (409) — do'kon/kuryer/foydalanuvchi
            // o'chirish bilan bir xil uslub: ikkinchi tasdiqda "majburan
            // o'chirish" taklif qilinadi. Boshqa xatolarda oyna yopilib,
            // banner ko'rinadi (`onError` allaqachon yozgan).
            const msg = err?.message || '';
            if (msg.includes('bog\'langan') || msg.includes('bloklang')) {
              modal.confirm({
                title: 'Hammasini majburan o\'chirish',
                content:
                  'Ushbu mahallaga do\'kon, kuryer, buyurtma yoki foydalanuvchi bog\'langan. ' +
                  'Ularni ham mahalla bilan birga MAJBURAN o\'chirib tashlamoqchimisiz? ' +
                  'Buyurtma va balans tarixi ham o\'chadi — bu amalni ortga qaytarib bo\'lmaydi. ' +
                  'Buning o\'rniga mahallani bloklashingiz mumkin.',
                okText: 'Ha, hammasini o\'chirish',
                cancelText: 'Bekor qilish',
                okButtonProps: { danger: true },
                onOk: async () => {
                  try {
                    await deleteNeighborhoodMutation.mutateAsync({ id, force: true });
                  } catch {
                    // Xato banner orqali ko'rinadi.
                  }
                },
              });
            }
          }
        },
      });
    },
    handleToggleNeighborhoodActive: (id: string, isActive: boolean) => {
      // `isActive` — YANGI kutilayotgan holat. Bloklashda (false)
      // qo'shimcha tasdiq so'raymiz: mijozlar mahallani ko'rmay qoladi.
      if (!isActive) {
        modal.confirm({
          title: 'Mahallani bloklash',
          content:
            'Bloklangandan so\'ng bu mahalla mijozlarga ko\'rinmaydi va ' +
            'unga yangi mijoz bog\'lana olmaydi. Do\'kon, kuryer va buyurtmalar ' +
            'saqlanadi — keyin istalgan payt blokdan chiqarishingiz mumkin. Davom etilsinmi?',
          okText: 'Ha, bloklash',
          cancelText: 'Bekor qilish',
          okButtonProps: { danger: true },
          onOk: async () => {
            try {
              await toggleNeighborhoodActiveMutation.mutateAsync({ id, isActive });
            } catch {
              // Xato banner orqali ko'rinadi.
            }
          },
        });
        return;
      }
      toggleNeighborhoodActiveMutation.mutate({ id, isActive });
    },
    handleAddSuperAdmin: (e: React.FormEvent) => {
      e.preventDefault();
      superAdminMutation.mutate();
    },
    handleRemoveSuperAdmin: (userRoleId: string) => {
      modal.confirm({
        title: 'Super Admin huquqini olish',
        content: 'Haqiqatan ham ushbu foydalanuvchidan Super Admin huquqini olmoqchimisiz?',
        okText: 'Ha, olib tashlash',
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await removeSuperAdminMutation.mutateAsync(userRoleId);
          } catch {
            // Yuqoridagi bilan bir xil sabab: oyna yopilsin, banner
            // ko'rinsin.
          }
        },
      });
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
    handleRevertUserRoleToCustomer: (roleId: string) => {
      modal.confirm({
        title: 'Rolni olib tashlash',
        content:
          'Ushbu foydalanuvchi mijozga (CUSTOMER) qaytariladi. Do\'kon/kuryer profili bo\'shaydi, lekin tarixi (buyurtma, balans) saqlanadi. Davom etilsinmi?',
        okText: 'Ha, mijozga qaytarish',
        cancelText: 'Bekor qilish',
        onOk: async () => {
          try {
            await revertUserRoleMutation.mutateAsync(roleId);
          } catch {
            // Xato banner orqali ko'rinadi.
          }
        },
      });
    },
    handleDeleteUser: (userId: string) => {
      modal.confirm({
        title: 'Foydalanuvchini butunlay o\'chirish',
        content:
          'Haqiqatan ham ushbu foydalanuvchini bazadan butunlay o\'chirmoqchimisiz? Bu amalni ortga qaytarib bo\'lmaydi.',
        okText: 'Ha, o\'chirish',
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await deleteUserMutation.mutateAsync({ userId, force: false });
          } catch (err: any) {
            const msg = err?.message || '';
            if (msg.includes('buyurtmalar') || msg.includes('tarix') || msg.includes('bog\'langan') || msg.includes('biriktirilgan')) {
              modal.confirm({
                title: 'Tarix bilan birga o\'chirish',
                content: 'Ushbu foydalanuvchida buyurtmalar, kuryer/do\'kon profili yoki tarixiy yozuvlar mavjud. Ularni ham birga majburan (force) o\'chirib tashlamoqchimisiz?',
                okText: 'Ha, majburan o\'chirish',
                cancelText: 'Bekor qilish',
                okButtonProps: { danger: true },
                onOk: async () => {
                  try {
                    await deleteUserMutation.mutateAsync({ userId, force: true });
                  } catch {
                    // Xato
                  }
                }
              });
            }
          }
        },
      });
    },
    handleDeleteStore: (storeId: string) => {
      modal.confirm({
        title: 'Do\'konni butunlay o\'chirish',
        content:
          'Haqiqatan ham ushbu do\'konni bazadan butunlay o\'chirmoqchimisiz? Do\'konga tegishli barcha mahsulotlar ham o\'chib ketadi.',
        okText: 'Ha, o\'chirish',
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await deleteStoreMutation.mutateAsync({ id: storeId, force: false });
          } catch (err) {
            // 409 — do'konda tarix bor. Server xabarida nima
            // o'chishi aynan yozilgan (nechta buyurtma, qancha
            // balans) — uni o'zgartirmasdan ko'rsatamiz.
            if (!isConflictError(err)) return;
            modal.confirm({
              title: 'Tarix bilan birga o\'chirish',
              content: `${err.message} Shunga qaramay majburan o'chirilsinmi?`,
              okText: 'Ha, majburan o\'chirish',
              cancelText: 'Bekor qilish',
              okButtonProps: { danger: true },
              onOk: async () => {
                try {
                  await deleteStoreMutation.mutateAsync({ id: storeId, force: true });
                } catch {
                  // Xato banner orqali ko'rinadi.
                }
              },
            });
          }
        },
      });
    },
    handleDeleteCourier: (courierId: string) => {
      modal.confirm({
        title: 'Kuryerni butunlay o\'chirish',
        content:
          'Haqiqatan ham ushbu kuryerni bazadan butunlay o\'chirmoqchimisiz? Bu amalni ortga qaytarib bo\'lmaydi.',
        okText: 'Ha, o\'chirish',
        cancelText: 'Bekor qilish',
        okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await deleteCourierMutation.mutateAsync({ id: courierId, force: false });
          } catch (err) {
            // 409 — kuryerda tarix bor. Server xabarida nima
            // bo'lishi aynan yozilgan (nechta buyurtma, qanchasi
            // yakunlanmagan) — uni o'zgartirmasdan ko'rsatamiz.
            //
            // Ilgari bu yerda xato MATNI kalit so'zlar bo'yicha
            // qidirilardi. Server so'zlashini biroz o'zgartirsa,
            // ikkinchi oyna umuman ochilmasdi va o'chirish sababsiz
            // to'xtab qolardi.
            if (!isConflictError(err)) return;
            modal.confirm({
              title: 'Tarix bilan birga o\'chirish',
              content: `${err.message} Shunga qaramay majburan o'chirilsinmi?`,
              okText: 'Ha, majburan o\'chirish',
              cancelText: 'Bekor qilish',
              okButtonProps: { danger: true },
              onOk: async () => {
                try {
                  await deleteCourierMutation.mutateAsync({ id: courierId, force: true });
                } catch {
                  // Xato banner orqali ko'rinadi.
                }
              },
            });
          }
        },
      });
    },
    handleToggleUserBlock: (userId: string, isBlocked: boolean) =>
      toggleUserBlockMutation.mutate({ userId, isBlocked }),
    handleResetPassword: (userId: string, password: string) =>
      resetPasswordMutation.mutate({ userId, password }),
  };
}
