import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StoreTileLike } from '../screens/shared';
import { useAuth } from '../context/AuthContext';
import { useLiveUpdates } from './useLiveUpdates';
import { explainOrderError } from './order-error-message';
import type { ViewType } from './form-types';

export type { ViewType } from './form-types';

/**
 * Mock rejimi — Telegram'siz brauzerda ochilganda.
 *
 * Server yo'q, shuning uchun so'rovlar o'rniga soxta ma'lumot
 * qaytariladi. Bu `queryFn` ICHIDA hal qilinadi: shunda react-query
 * uchun mock ham, haqiqiy ma'lumot ham bir xil ko'rinadi va qolgan
 * kodda "mock'mi?" degan shart takrorlanmaydi.
 */
const MOCK_TOKEN = 'mock-access-token';

const MOCK_STORE = {
  id: 'store-123',
  name: "Qo'rg'on Minimarket",
  category: 'Oziq-ovqat',
  status: 'ACTIVE',
  phoneNumber: '+998991234567',
  address: "Navoiy ko'chasi, 22-uy",
  neighborhoodId: 'n-1',
  isOpen: true,
};

const MOCK_BALANCE = {
  id: 'bal-123',
  amount: '45000.00',
  currency: 'UZS',
  minThreshold: '10000.00',
  isSufficient: true,
};

const MOCK_ORDER = {
  id: 'ord-pending',
  orderCode: '483920',
  status: 'WAITING_FOR_STORE',
  storeId: 'store-123',
  storeName: "Qo'rg'on Minimarket",
  customerName: 'Anvar Karimov',
  customerPhone: '+998901234567',
  subtotalAmount: '0.00',
  deliveryFee: '0.00',
  totalAmount: '0.00',
  deliveryAddress: "Navoiy ko'chasi, 12-uy",
  customerNote: null,
  expiresAt: new Date(Date.now() + 4 * 60_000).toISOString(),
  createdAt: new Date().toISOString(),
};

/**
 * Mini App holati.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Server holati — react-query, UI holati — useState
 *
 *  Ilgari bu hook har ro'yxat uchun `useState`, uchta `load*()`
 *  funksiyasi va har amaldan keyin qo'lda `await loadDashboardData()`
 *  dan iborat edi. Har yangi amal "qayta yuklashni unutmaslik" ni
 *  talab qilardi.
 *
 *  Endi mutatsiya tugagach kesh yangilanadi va so'rovlar O'ZI qayta
 *  yuklanadi. `currentView` ga bog'liq so'rovlar esa `enabled` orqali
 *  faqat kerak bo'lganda ishga tushadi — ilgari buni `useEffect`
 *  qilardi.
 *
 *  Modal va input holati bu yerda QOLADI: ular server holati emas.
 * ══════════════════════════════════════════════════════════════════════
 */
const useAppState = () => {
  const { session, switchRole, redeemInvite, fetchApi } = useAuth();
  const queryClient = useQueryClient();

  const role = session?.activeRole?.role;
  const isStoreOwner = role === 'STORE_OWNER';
  const isCourier = role === 'COURIER';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isAdmin = role === 'ADMIN';
  const isCustomer = role === 'CUSTOMER';

  const isMock = session?.accessToken === MOCK_TOKEN;

  const [currentView, setCurrentView] = useState<ViewType>('dashboard');
  const [localError, setLocalError] = useState<string | null>(null);

  /** Bir nechta so'rovni bitta kalit ostida yangilash uchun. */
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['app'] });

  // ── Asosiy ma'lumot ───────────────────────────────────────────────
  //
  // ADMIN va SUPER_ADMIN bu hook'ga umuman kelmaydi — ular alohida
  // admin saytida. Shuning uchun bu yerda ularning so'rovlari YO'Q.
  const dashboardQuery = useQuery({
    queryKey: ['app', 'dashboard', role],
    enabled: Boolean(session) && !isAdmin && !isSuperAdmin,
    queryFn: async () => {
      if (isMock) {
        return {
          orders: isCustomer ? [] : [MOCK_ORDER],
          stores: [] as StoreTileLike[],
          storeData: isStoreOwner ? MOCK_STORE : null,
          courierData: isCourier
            ? {
                id: 'courier-123',
                fullName: 'Test Kuryer',
                phoneNumber: '+998901234567',
                vehicleType: 'Moped',
                isOnline: true,
              }
            : null,
          balance: isCustomer ? null : MOCK_BALANCE,
        };
      }

      // Mijozda balans yo'q — u faqat buyurtma va do'konlarni ko'radi.
      if (isCustomer) {
        const [orders, stores] = await Promise.all([
          fetchApi('/orders?limit=50'),
          fetchApi('/stores'),
        ]);
        return {
          orders: orders.data ?? [],
          stores: (stores.data ?? []) as StoreTileLike[],
          storeData: null,
          courierData: null,
          balance: null,
        };
      }

      // Do'konchi va kuryer: profil + balans + buyurtmalar.
      const storeData = isStoreOwner ? (await fetchApi('/stores/me')).data : null;

      // Kuryer profili sessiyadan quriladi — buning uchun alohida
      // endpoint yo'q va kerak bo'lgan maydonlar tokenda bor.
      const courierData =
        isCourier && session
          ? {
              id: session.activeRole?.courierId,
              fullName: `${session.user.firstName} ${session.user.lastName ?? ''}`.trim(),
              phoneNumber: session.user.phoneNumber,
              vehicleType: 'Moped',
              isOnline: true,
            }
          : null;

      const [balance, orders] = await Promise.all([
        fetchApi('/balances/me'),
        fetchApi('/orders?limit=50'),
      ]);

      return {
        orders: orders.data ?? [],
        stores: [] as StoreTileLike[],
        storeData,
        courierData,
        balance: balance.data ?? null,
      };
    },
  });

  /**
   * Balans tarixi — faqat "Balans" ekrani ochilganda.
   *
   * `enabled` ilgarigi `useEffect(() => { if (view === 'history') ... })`
   * o'rnini bosadi va ortiqcha so'rovni ham to'sadi: ekran yopilib
   * qayta ochilsa, kesh'dagi ma'lumot darhol ko'rinadi.
   */
  const historyQuery = useQuery({
    queryKey: ['app', 'transactions'],
    enabled: currentView === 'history' && Boolean(session),
    queryFn: async () => {
      if (isMock) {
        return [
          {
            id: 'tx-1',
            type: 'COMMISSION_DEDUCTION',
            direction: 'DEBIT',
            amount: '2000.00',
            balanceAfter: '43000.00',
            relatedOrderCode: '483900',
            note: 'Yetkazilgan buyurtma komissiyasi',
            createdAt: new Date().toISOString(),
          },
        ];
      }
      const res = await fetchApi('/balances/me/transactions?limit=20');
      return res.data ?? [];
    },
  });

  /** Kuryerlar ro'yxati — do'konchi biriktirish oynasini ochganda. */
  const couriersQuery = useQuery({
    queryKey: ['app', 'couriers'],
    enabled: currentView === 'couriers' && Boolean(session),
    queryFn: async () => {
      if (isMock) {
        return [
          {
            id: 'c-1',
            fullName: 'Anvar Karimov',
            phoneNumber: '+998901112233',
            vehicleType: 'Velosiped',
            isOnline: true,
            activeOrderCount: 0,
            isAvailable: true,
          },
        ];
      }
      const res = await fetchApi('/couriers');
      return res.data ?? [];
    },
  });

  // ── Real-time ─────────────────────────────────────────────────────
  const { realtimeStatus, liveNotification, setLiveNotification, orderTimers } = useLiveUpdates({
    // Mock rejimda ulanmaymiz — server yo'q.
    accessToken: session && !isMock ? session.accessToken : null,
    role,
    onRefresh: () => void refresh(),
  });

  const wsConnected = realtimeStatus === 'connected';

  // ── Amallar ───────────────────────────────────────────────────────

  const reportError = (err: unknown) => {
    setLocalError(err instanceof Error ? err.message : 'Amal bajarilmadi');
  };

  /**
   * Buyurtma ustidagi oddiy amallar.
   *
   * Hammasi bir xil shaklda: so'rov yubor, muvaffaqiyatda kesh'ni
   * yangila. Har biri uchun alohida mutatsiya yozish takror bo'lardi,
   * shuning uchun bitta mutatsiya funksiyani qabul qiladi.
   */
  const orderAction = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn().then(() => undefined),
    onMutate: () => setLocalError(null),
    onError: reportError,
    onSuccess: () => refresh(),
  });

  const run = (fn: () => Promise<unknown>) => orderAction.mutateAsync(fn);

  const shiftMutation = useMutation({
    mutationFn: async (vars: { isOpen: boolean; isOnline: boolean }) => {
      if (isMock) return;
      if (isStoreOwner) {
        await fetchApi(vars.isOpen ? '/stores/me/close' : '/stores/me/open', { method: 'POST' });
      } else if (isCourier) {
        await fetchApi('/couriers/me/online', {
          method: 'POST',
          body: JSON.stringify({ isOnline: !vars.isOnline }),
        });
      }
    },
    onMutate: () => setLocalError(null),
    onError: reportError,
    onSuccess: () => refresh(),
  });

  /**
   * Buyurtma yaratadi.
   *
   * Boshqa amallardan farqi: natija chaqiruvchiga QAYTARILADI, chunki
   * ekran muvaffaqiyatda yopilishi, xatoda esa kiritilgan matn bilan
   * ochiq qolishi kerak.
   */
  const createOrderMutation = useMutation({
    mutationFn: async (input: {
      storeId: string;
      deliveryAddress: string;
      customerNote?: string;
    }) => {
      await fetchApi('/orders', { method: 'POST', body: JSON.stringify(input) });
    },
    onMutate: () => setLocalError(null),
    onError: (err: unknown) => {
      setLocalError(explainOrderError(err instanceof Error ? err.message : undefined));
    },
    onSuccess: () => refresh(),
  });

  const redeemMutation = useMutation({
    mutationFn: (code: string) => redeemInvite(code),
    onMutate: () => setLocalError(null),
    onError: reportError,
    onSuccess: () => {
      setCurrentView('dashboard');
      return refresh();
    },
  });

  const data = dashboardQuery.data;

  const actionLoading =
    orderAction.isPending ||
    shiftMutation.isPending ||
    createOrderMutation.isPending ||
    redeemMutation.isPending;

  // So'rov xatosi ham umumiy bannerga tushadi.
  const queryError = dashboardQuery.error ?? historyQuery.error ?? couriersQuery.error;
  const error =
    localError ?? (queryError instanceof Error ? queryError.message : null);

  return {
    // rollar
    role, isStoreOwner, isCourier, isSuperAdmin, isAdmin, isCustomer,

    // ma'lumot
    initialLoading: dashboardQuery.isLoading,
    stores: data?.stores ?? [],
    orders: data?.orders ?? [],
    storeData: data?.storeData ?? null,
    courierData: data?.courierData ?? null,
    balance: data?.balance ?? null,
    transactions: historyQuery.data ?? [],
    couriers: couriersQuery.data ?? [],

    // navigatsiya
    currentView, setCurrentView,

    // holat
    actionLoading,
    localError: error,
    wsConnected,
    realtimeStatus,
    orderTimers,
    liveNotification, setLiveNotification,

    /** Xatodan keyin "Qayta urinish" tugmasi uchun. */
    loadDashboardData: refresh,

    // ── Parametrli amallar ──────────────────────────────────────────
    confirmOrder: (orderId: string, subtotalAmount: string, deliveryFee: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/confirm`, {
          method: 'POST',
          body: JSON.stringify({ subtotalAmount, deliveryFee }),
        }),
      ),

    rejectOrder: (orderId: string, reason: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),
      ),

    assignCourierTo: (orderId: string, courierId: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/assign-courier`, {
          method: 'POST',
          body: JSON.stringify({ courierId }),
        }),
      ),

    failDelivery: (orderId: string, reason: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/fail`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),
      ),

    cancelOrder: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/cancel`, { method: 'POST' })),

    createOrder: async (input: {
      storeId: string;
      deliveryAddress: string;
      customerNote?: string;
    }): Promise<boolean> => {
      try {
        await createOrderMutation.mutateAsync(input);
        return true;
      } catch {
        // Xato allaqachon `onError` da bannerga yozilgan.
        return false;
      }
    },

    redeemCode: (code: string) => redeemMutation.mutateAsync(code),

    switchToRole: async (targetRole: string) => {
      setLocalError(null);
      const found = session?.roles.find((r) => r.role === targetRole);
      if (!found) return;
      try {
        await switchRole(found.userRoleId);
      } catch (err) {
        reportError(err);
      }
    },

    // ── Smena ───────────────────────────────────────────────────────
    handleToggleSmena: () =>
      shiftMutation.mutate({
        isOpen: Boolean(data?.storeData?.isOpen),
        isOnline: Boolean(data?.courierData?.isOnline),
      }),

    // ── Kuryer bosqichlari ──────────────────────────────────────────
    handleCourierAccept: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/accept`, { method: 'POST' })),
    handleCourierReject: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/reject-assignment`, { method: 'POST' })),
    handleCourierPickup: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/pickup`, { method: 'POST' })),
    handleCourierTransit: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/transit`, { method: 'POST' })),
    handleCourierDeliver: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/deliver`, { method: 'POST' })),
  };
};

export default useAppState;
