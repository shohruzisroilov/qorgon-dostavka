import { useEffect, useRef } from 'react';

/**
 * Cheksiz skroll — ro'yxat oxiridagi "kuzatuv nuqtasi" ko'ringanda
 * keyingi sahifani so'raydi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega `IntersectionObserver`, `scroll` hodisasi emas:
 *
 *  Mini App'da skroll `window` da (ekranlarning o'zida `overflow`
 *  yo'q). `scroll` hodisasiga ulanish har bir kadrda `scrollHeight`
 *  ni o'lchashni talab qilardi — bu majburiy reflow va past
 *  telefonlarda sezilarli sakrash.
 *
 *  Kuzatuvchi esa brauzer ichida ishlaydi va faqat nuqta ko'ringanda
 *  bir marta uyg'onadi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * `rootMargin` — bir ekran balandligi oldindan: keyingi sahifa
 * foydalanuvchi ro'yxat oxiriga YETIB KELGUNCHA yuklanib ulgursin.
 */
export function useInfiniteScroll<T extends HTMLElement = HTMLDivElement>({
  hasMore,
  loading,
  onLoadMore,
}: {
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
}) {
  const sentinelRef = useRef<T | null>(null);

  // `onLoadMore` har renderda yangi funksiya bo'lishi mumkin. U to'g'ridan
  // -to'g'ri bog'liqlikka qo'yilsa kuzatuvchi har renderda uzilib-ulanardi
  // va ko'rinib turgan nuqta qayta-qayta ishga tushardi.
  const loadMoreRef = useRef(onLoadMore);
  useEffect(() => {
    loadMoreRef.current = onLoadMore;
  }, [onLoadMore]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMoreRef.current();
      },
      { rootMargin: '100% 0px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading]);

  return sentinelRef;
}
