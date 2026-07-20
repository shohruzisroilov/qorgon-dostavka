/**
 * Server xatosini mijoz tushunadigan matnga aylantiradi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu kerak
 *
 *  Server xabarlari to'g'ri, lekin ular TEXNIK holatni tasvirlaydi:
 *  "Do'kon balansi yetarli emas". Mijoz uchun bu ma'nosiz — bu uning
 *  aybi emas va u buni tuzata olmaydi.
 *
 *  Bu funksiya har bir holatni foydalanuvchi BAJARA OLADIGAN amalga
 *  aylantiradi: "Boshqa do'konni tanlang".
 * ══════════════════════════════════════════════════════════════════════
 */
export function explainOrderError(message?: string): string {
  const text = message ?? '';

  if (text.includes('balans')) {
    return 'Bu do\'kon hozir buyurtma qabul qila olmaydi. Boshqa do\'konni tanlang.';
  }
  if (text.includes('tugallanmagan')) {
    return 'Sizda tugallanmagan buyurtma bor. Avval uni yakunlang yoki bekor qiling.';
  }
  if (text.includes('yopiq') || text.includes('ochiq emas')) {
    return 'Do\'kon ish tugatdi. Boshqa do\'konni tanlang.';
  }
  if (text.includes('mahalla')) {
    return 'Profilingizda mahalla ko\'rsatilmagan. Administratorga murojaat qiling.';
  }

  return text || 'Buyurtma yuborilmadi. Qayta urinib ko\'ring.';
}
