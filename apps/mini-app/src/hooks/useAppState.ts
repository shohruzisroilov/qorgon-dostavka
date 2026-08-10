import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginationMeta } from '@qorgon/types';
import type { StoreTileLike } from '../screens/shared';
import { useAuth } from '../context/AuthContext';
import { useLiveUpdates } from './useLiveUpdates';
import { explainOrderError } from './order-error-message';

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
 *  yuklanadi. Ro'l-ga bog'liq so me so'rovlar `enabled` orqali faqat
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

  /**
   * Bir nechta so'rovni bitta kalit ostida yangilash uchun.
   *
   * Buyurtma sahifasi (`order-detail`) alohida kalitda yashaydi va
   * `['app']` bilan yangilanmaydi. Amal aynan shu sahifada bajarilsa
   * (masalan mijoz buyurtmani bekor qilsa), u eski holatni ko'rsatib
   * turaverardi — tugma joyida qolib, ikkinchi bosishda xato berardi.
   */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['app'] }),
      queryClient.invalidateQueries({ queryKey: ['order-detail'] }),
    ]);

  // ── Asosiy ma'lumot ───────────────────────────────────────────────
  //
  // ADMIN va SUPER_ADMIN bu hook'ga umuman kelmaydi — ular alohida
  // admin saytida. Shuning uchun bu yerda ularning so'rovlari YO'Q.
  const dashboardQuery = useQuery({
    queryKey: ['app', 'dashboard', role],
    enabled: Boolean(session) && !isAdmin && !isSuperAdmin,
    queryFn: async () => {
      if (isCustomer) {
        // Do'konlar bu yerda EMAS — ular sahifalab yuklanadi
        // (`storesInfiniteQuery`).
        return { storeData: null, courierData: null, balance: null };
      }

      const storeData = isStoreOwner ? (await fetchApi('/stores/me')).data : null;
      const courierData = isCourier ? (await fetchApi('/couriers/me')).data : null;

      const balance = await fetchApi('/balances/me');

      return {
        storeData,
        courierData,
        balance: balance.data ?? null,
      };
    },
  });

  /**
   * Mahalladagi do'konlar — pagination bilan (10 tadan).
   *
   * Faqat mijozda: do'konchi va kuryer bu ro'yxatni ko'rmaydi. Skroll
   * pastga tushgani sari keyingi sahifa yuklanadi — usiz server
   * sukutiga (20 ta) tushib qolinardi va 21-do'kon ko'rinmasdi.
   */
  const storesInfiniteQuery = useInfiniteQuery({
    queryKey: ['app', 'stores'],
    enabled: Boolean(session) && isCustomer,
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) => {
      const res = await fetchApi(`/stores?page=${pageParam}&limit=10`);
      return {
        data: (res.data ?? []) as StoreTileLike[],
        meta: res.meta as PaginationMeta | undefined,
      };
    },
    getNextPageParam: (lastPage) => {
      if (!lastPage.meta) return undefined;
      return lastPage.meta.page < lastPage.meta.totalPages ? lastPage.meta.page + 1 : undefined;
    },
  });

  const stores = storesInfiniteQuery.data?.pages.flatMap((p) => p.data) ?? [];

  /**
   * Buyurtmalar ro'yxati va tarixi — pagination bilan (oxirgi 10 ta).
   */
  const ordersInfiniteQuery = useInfiniteQuery({
    queryKey: ['app', 'orders', role],
    enabled: Boolean(session) && !isAdmin && !isSuperAdmin,
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) => {
      const res = await fetchApi(`/orders?page=${pageParam}&limit=10`);
      return {
        data: res.data ?? [],
        meta: res.meta as PaginationMeta | undefined,
      };
    },
    getNextPageParam: (lastPage) => {
      if (!lastPage.meta) return undefined;
      return lastPage.meta.page < lastPage.meta.totalPages ? lastPage.meta.page + 1 : undefined;
    },
  });

  const orders = ordersInfiniteQuery.data?.pages.flatMap((p) => p.data) ?? [];

  /**
   * Balans tarixi — do'konchi/kuryer uchun (mijozda balans yo'q).
   * Pagination bilan (oxirgi 10 ta tranzaksiya).
   */
  const historyQuery = useInfiniteQuery({
    queryKey: ['app', 'transactions'],
    enabled: (isStoreOwner || isCourier) && Boolean(session),
    initialPageParam: 1,
    queryFn: async ({ pageParam = 1 }) => {
      const res = await fetchApi(`/balances/me/transactions?page=${pageParam}&limit=10`);
      return {
        data: res.data ?? [],
        meta: res.meta as PaginationMeta | undefined,
      };
    },
    getNextPageParam: (lastPage) => {
      if (!lastPage.meta) return undefined;
      return lastPage.meta.page < lastPage.meta.totalPages ? lastPage.meta.page + 1 : undefined;
    },
  });

  const transactions = historyQuery.data?.pages.flatMap((p) => p.data) ?? [];

  /*
    ══════════════════════════════════════════════════════════════════
     KURYERLAR RO'YXATI BU YERDA YO'Q — VA BO'LMASLIGI KERAK.

     Do'konchi kuryerni QO'LDA TANLAMAYDI. U "Kuryer chaqirish" ni
     bosadi, buyurtma mahalladagi barcha mos kuryerlarga e'lon
     qilinadi va KIM BIRINCHI QABUL QILSA — o'sha oladi
     (`acceptCourierAssignment` da `courierId` tekshiruvi va
     `expectedStatus` bilan poyga hal qilinadi).

     Ilgari bu yerda `/couriers` so'rovi turardi va u har safar
     do'kon paneli ochilganda bekorga ketardi: javob faqat hech
     qachon render qilinmaydigan `AssignSheet` ga uzatilardi.
    ══════════════════════════════════════════════════════════════════
  */

  /**
   * Daromad/savdo statistikasi — kunlik/oylik/yillik.
   *
   * Kuryer va do'kon endpointlari turli kalit qaytaradi (`earnings` va
   * `revenue`), shuning uchun bu yerda yagona shaklga (`amount`)
   * keltiramiz — ekran ikkala rol uchun bir xil bo'ladi.
   */
  const analyticsQuery = useQuery({
    queryKey: ['app', 'analytics', role],
    enabled: (isStoreOwner || isCourier) && Boolean(session),
    queryFn: async () => {
      const res = await fetchApi(isStoreOwner ? '/store/analytics' : '/courier/analytics');
      const d = res.data;
      if (!d) return null;
      const pick = (p: { count?: number; earnings?: string; revenue?: string } | undefined) => ({
        count: p?.count ?? 0,
        amount: p?.earnings ?? p?.revenue ?? '0',
      });
      return { today: pick(d.today), month: pick(d.month), year: pick(d.year) };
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
  const queryError =
    dashboardQuery.error ??
    storesInfiniteQuery.error ??
    ordersInfiniteQuery.error ??
    historyQuery.error;
  const loadError = queryError instanceof Error ? queryError.message : null;
  const actionError = localError;

  return {
    // rollar
    role, isStoreOwner, isCourier, isSuperAdmin, isAdmin, isCustomer,

    // ma'lumot
    initialLoading: dashboardQuery.isLoading || storesInfiniteQuery.isLoading,
    stores,
    hasMoreStores: Boolean(storesInfiniteQuery.hasNextPage),
    loadingMoreStores: storesInfiniteQuery.isFetchingNextPage,
    loadMoreStores: () => void storesInfiniteQuery.fetchNextPage(),

    orders,
    hasMoreOrders: Boolean(ordersInfiniteQuery.hasNextPage),
    loadingMoreOrders: ordersInfiniteQuery.isFetchingNextPage,
    loadMoreOrders: () => void ordersInfiniteQuery.fetchNextPage(),

    storeData: data?.storeData ?? null,
    courierData: data?.courierData ?? null,
    balance: data?.balance ?? null,

    transactions,
    hasMoreTransactions: Boolean(historyQuery.hasNextPage),
    loadingMoreTransactions: historyQuery.isFetchingNextPage,
    loadMoreTransactions: () => void historyQuery.fetchNextPage(),

    analytics: analyticsQuery.data ?? null,
    analyticsLoading: analyticsQuery.isLoading,
    analyticsError: analyticsQuery.error instanceof Error ? analyticsQuery.error.message : null,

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
    // Qabul qilish — summasiz, darhol. Taymer to'xtaydi.
    confirmOrder: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/confirm`, { method: 'POST' })),

    // Kuryer chaqirish. Birinchi marta mahsulot summasi kiritiladi;
    // qayta chaqirishda summa allaqachon bor, shuning uchun ixtiyoriy.
    markOrderReady: (orderId: string, subtotalAmount?: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/ready`, {
          method: 'POST',
          body: JSON.stringify(subtotalAmount !== undefined ? { subtotalAmount } : {}),
        }),
      ),

    updateOrderSubtotal: (orderId: string, subtotalAmount: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/subtotal`, {
          method: 'POST',
          body: JSON.stringify({ subtotalAmount }),
        }),
      ),

    rejectOrder: (orderId: string, reason: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),
      ),

    releaseDelivery: (orderId: string, reason: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/release`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),
      ),

    cancelOrder: (orderId: string, reason?: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        }),
      ),

    submitOrderReview: (orderId: string, rating: number, comment?: string) =>
      run(() =>
        fetchApi(`/orders/${orderId}/review`, {
          method: 'POST',
          body: JSON.stringify({ rating, comment }),
        }),
      ),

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
    handleCourierDeliver: (orderId: string) =>
      run(() => fetchApi(`/orders/${orderId}/deliver`, { method: 'POST' })),
    // ── API ──────────────────────────────────────────────────────────
    fetchApi,
  };
};

export default useAppState;
