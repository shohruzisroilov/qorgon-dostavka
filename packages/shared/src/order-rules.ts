import { OrderStatus } from '@qorgon/types';

/**
 * Buyurtma qoidalari — server va client BIR XIL javob berishi kerak.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bitta joyda
 *
 *  "Mijoz bekor qila oladimi?" savoli ikki joyda so'raladi: server
 *  amalni rad etish uchun, mini-app esa tugmani ko'rsatish uchun.
 *  Ilgari qoida ikkalasida alohida yozilgan edi va ular ajralib
 *  ketishi mumkin — o'shanda mijoz tugmani ko'radi, bosadi va xato
 *  oladi (yoki aksincha, haqli bo'lgani holda tugmani ko'rmaydi).
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * Mijoz buyurtmani bekor qila oladimi?
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Chegara — SUMMA, tasdiqlash emas
 *
 *  Ilgari chegara "do'kon qabul qilgunga qadar" edi. Lekin qabul
 *  qilish endi DARHOL bo'ladi (summasiz — `confirmByStore`), shuning
 *  uchun bexosdan berilgan buyurtma bir necha soniyada bekor qilib
 *  bo'lmaydigan holatga o'tib ketardi. Mijoz esa do'konga qo'ng'iroq
 *  qila olmaydi (bu bosqichda telefon raqam unga ko'rinmaydi).
 *
 *  Haqiqiy chegara — do'kon MAHSULOT SUMMASINI kiritgan payt
 *  (`markReadyByStore`). Shu paytdan do'kon buyurtmani tayyorlab,
 *  narxini belgilagan bo'ladi. Undan keyin faqat admin bekor qiladi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * @param subtotalAmount DTO'dagi string yoki DB'dagi Decimal — ikkalasi
 *                       ham `Number(...)` ga tushadi. Aniqlik shart emas:
 *                       bizni faqat "0 dan katta emasmi" qiziqtiradi.
 */
export function canCustomerCancelOrder(params: {
  status: OrderStatus;
  subtotalAmount?: Amount;
}): boolean {
  const { status } = params;

  const beforeStoreStartsPreparing =
    status === OrderStatus.NEW ||
    status === OrderStatus.WAITING_FOR_STORE ||
    status === OrderStatus.STORE_ACCEPTED;

  if (!beforeStoreStartsPreparing) return false;

  // COURIER_SEARCHING dan kuryer topilmay STORE_ACCEPTED ga QAYTGAN
  // buyurtmada summa allaqachon kiritilgan — u yana bekor qilinadigan
  // bo'lib qolmasligi kerak. Shuning uchun status yetarli emas.
  return !hasStoreSetAmount(params.subtotalAmount);
}

/**
 * Do'konchi buyurtmani rad eta / bekor qila oladimi?
 *
 * Do'konchi faqat MAHSULOT SUMMASINI KIRITGUNGA QADAR buyurtmani
 * bekor/rad eta oladi. Summa kiritilgandan keyin (do'kon mahsulotni
 * tayyorlab, kuryer chaqirgan payt) do'konchi buyurtmani bekor qila olmaydi.
 */
export function canStoreCancelOrder(params: {
  status: OrderStatus;
  subtotalAmount?: Amount;
}): boolean {
  const isCancelableStatus =
    params.status === OrderStatus.WAITING_FOR_STORE ||
    params.status === OrderStatus.STORE_ACCEPTED;

  if (!isCancelableStatus) return false;

  return !hasStoreSetAmount(params.subtotalAmount);
}

/** DTO'da string, Prisma'da `Decimal` — ikkalasi ham qabul qilinadi. */
type Amount = string | number | { toString(): string } | null;

/** Do'kon mahsulot summasini kiritganmi? */
export function hasStoreSetAmount(subtotalAmount?: Amount): boolean {
  if (subtotalAmount === null || subtotalAmount === undefined) return false;

  const value = Number(
    typeof subtotalAmount === 'object' ? subtotalAmount.toString() : subtotalAmount,
  );

  return Number.isFinite(value) && value > 0;
}
