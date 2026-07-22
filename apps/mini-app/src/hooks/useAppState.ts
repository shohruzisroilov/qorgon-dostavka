import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StoreTileLike } from '../screens/shared';
import { useAuth } from '../context/AuthContext';
import { useLiveUpdates } from './useLiveUpdates';
import { explainOrderError } from './order-error-message';

/**
 * Mock rejimi — Telegram'siz brauzerda ochilganda.
 *
 * Server yo'q, shuning uchun so'rovlar o'rniga soxta ma'lumot
 * qaytariladi. Bu `queryFn` ICHIDA hal qilinadi: shunda react-query
 * uchun mock ham, haqiqiy ma'lumot ham bir xil ko'rinadi va qolgan
 * kodda "mock'mi?" degan shart takrorlanmaydi.
 */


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
 *  yuklanadi. Ro'l-ga bog'liq so'rovlar `enabled` orqali faqat
 *  kerakli rolda ishga tushadi — ilgari buni `useEffect` qilardi.
 *
 *  Modal va input holati bu yerda QOLADI: ular server holati emas.
 * ══════════════════════════════════════════════════════════════════════
 */
const useAppState = () => {
  const { session, redeemInvite, fetchApi } = useAuth();
  const queryClient = useQueryClient();

  const role = session?.role?.role;
  const isStoreOwner = role === 'STORE_OWNER';
  const isCourier = role === 'COURIER';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isAdmin = role === 'ADMIN';
  const isCustomer = role === 'CUSTOMER';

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
      //
      // Ikkalasi ham ADMIN kiritgan yozuvdan keladi (`/stores/me`,
      // `/couriers/me`), Telegram/sessiyadan EMAS — mijozga ko'rinadigan
      // nom/telefon SUPER_ADMIN belgilagan qiymatdir va kuryer/do'konchi
      // uni tahrirlay olmaydi.
      const storeData = isStoreOwner ? (await fetchApi('/stores/me')).data : null;
      const courierData = isCourier ? (await fetchApi('/couriers/me')).data : null;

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
   * Balans tarixi — do'konchi/kuryer uchun (mijozda balans yo'q).
   *
   * Ilgari `currentView === 'history'` bilan cheklangan edi, lekin
   * `setCurrentView('history')` HECH QAYERDA chaqirilmasdi (Balans
   * ekrani React Router orqali ochiladi, bu eski `currentView`
   * sxemasi bilan bog'lanmagan) — natijada bu so'rov HECH QACHON
   * yoqilmasdi va Balans ekranidagi tarix doim BO'SH ko'rinardi.
   */
  const historyQuery = useQuery({
    queryKey: ['app', 'transactions'],
    enabled: (isStoreOwner || isCourier) && Boolean(session),
    queryFn: async () => {

      const res = await fetchApi('/balances/me/transactions?limit=20');
      return res.data ?? [];
    },
  });

  /**
   * Kuryerlar ro'yxati — do'konchi "Kuryer qidirish" bosganda kerak.
   *
   * Ilgari `currentView === 'couriers'` bilan cheklangan edi, lekin
   * hech qayerda `setCurrentView('couriers')` chaqirilmasdi (eski,
   * ishlatilmay qolgan navigatsiya sxemasidan meros) — natijada bu
   * so'rov HECH QACHON yoqilmasdi va ro'yxat doim bo'sh qaytardi,
   * "Mahallada kuryer yo'q" degan noto'g'ri xabar chiqardi, hatto
   * kuryer bor bo'lsa ham.
   */
  const couriersQuery = useQuery({
    queryKey: ['app', 'couriers'],
    enabled: isStoreOwner && Boolean(session),
    queryFn: async () => {

      const res = await fetchApi('/couriers');
      return res.data ?? [];
    },
  });

  // ── Real-time ─────────────────────────────────────────────────────
  const { realtimeStatus, liveNotification, setLiveNotification, orderTimers } = useLiveUpdates({
    accessToken: session?.accessToken ?? null,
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
      deliveryAddress?: string;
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
    onSuccess: () => refresh(),
  });

  const data = dashboardQuery.data;

  const actionLoading =
    orderAction.isPending ||
    shiftMutation.isPending ||
    createOrderMutation.isPending ||
    redeemMutation.isPending;

  /**
   * Ikki turdagi xato ATAYLAB ajratilgan.
   *
   * Ilgari ular BITTA `error` o'zgaruvchiga tushardi va har qanday
   * amal xatosi (masalan "Ishni boshlash" bosilganda balans yetarli
   * emas) ekranni to'liq ErrorState'ga almashtirib qo'yardi — hatto
   * haqiqiy sabab ko'rsatilmasdi, faqat umumiy "Ma'lumotni yuklab
   * bo'lmadi" chiqardi.
   *
   *   `loadError`   — boshlang'ich ma'lumot YUKLANMADI. Butun ekran
   *                   ErrorState bilan almashishga arziydi.
   *   `actionError` — bitta AMAL muvaffaqiyatsiz bo'ldi. Qolgan ekran
   *                   ishlayveradi, faqat kichik banner chiqadi.
   */
  const queryError = dashboardQuery.error ?? historyQuery.error ?? couriersQuery.error;
  const loadError = queryError instanceof Error ? queryError.message : null;
  const actionError = localError;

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

    // holat
    actionLoading,
    loadError,
    actionError,
    clearActionError: () => setLocalError(null),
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
      deliveryAddress?: string;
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

    // `switchToRole` olib tashlandi: foydalanuvchida bitta rol bor va
    // uni faqat administrator o'zgartira oladi.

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
