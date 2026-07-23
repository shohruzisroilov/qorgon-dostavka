/**
 * `SystemSettings` kalitlari.
 *
 * Nega konstanta: kalit — bu string, va string xato yozilsa (masalan
 * `commission.store.ammount`) kod kompilyatsiya bo'ladi, lekin runtime'da
 * `null` qaytadi va komissiya 0 bo'lib qoladi. Konstanta bu xatoni
 * compile-time'ga ko'chiradi.
 */
export const SettingKey = {
  /** Tugallangan buyurtma uchun do'kondan yechiladigan qat'iy summa. */
  COMMISSION_STORE_AMOUNT: 'commission.store.amount',
  /** Tugallangan buyurtma uchun kuryerdan yechiladigan qat'iy summa. */
  COMMISSION_COURIER_AMOUNT: 'commission.courier.amount',
  /** Bundan past balansda do'kon/kuryer yangi buyurtma qabul qila olmaydi. */
  BALANCE_MIN_THRESHOLD: 'balance.min_threshold',
  /** Do'kon buyurtmani necha daqiqada tasdiqlashi kerak (keyin avto-bekor). */
  ORDER_CONFIRM_TIMEOUT_MINUTES: 'order.confirm_timeout_minutes',
  /** Kuryer taklifni necha daqiqada qabul qilishi kerak. */
  ORDER_COURIER_ACCEPT_TIMEOUT_MINUTES: 'order.courier_accept_timeout_minutes',
  /**
   * Kuryer yetkazib berish (xizmat) haqi — SUPER_ADMIN mahalla bo'yicha
   * belgilaydi. Do'konchi kiritmaydi: buyurtma tayyor bo'lganda shu
   * qiymat avtomatik qo'shiladi.
   */
  ORDER_DELIVERY_FEE: 'order.delivery_fee',
  /** Buyurtmaning maksimal yetkazib berish narxi (validatsiya chegarasi). */
  ORDER_MAX_DELIVERY_FEE: 'order.max_delivery_fee',
  /** Buyurtmaning maksimal summasi (do'konchi xato kiritishidan himoya). */
  ORDER_MAX_SUBTOTAL: 'order.max_subtotal',
} as const;

export type SettingKey = (typeof SettingKey)[keyof typeof SettingKey];

/**
 * Boshlang'ich qiymatlar (so'mda).
 *
 * Bular seed'da yoziladi va keyin ADMIN panel orqali o'zgartiriladi.
 * Kodda hech qachon hardcode qilinmaydi — har doim DB'dan o'qiladi.
 */
export const DEFAULT_SETTINGS: ReadonlyArray<{
  key: SettingKey;
  value: string;
  description: string;
}> = [
  {
    key: SettingKey.COMMISSION_STORE_AMOUNT,
    value: '3000',
    description: 'Har bir tugallangan buyurtma uchun do\'kon balansidan yechiladigan summa (so\'m)',
  },
  {
    key: SettingKey.COMMISSION_COURIER_AMOUNT,
    value: '2000',
    description: 'Har bir tugallangan buyurtma uchun kuryer balansidan yechiladigan summa (so\'m)',
  },
  {
    key: SettingKey.BALANCE_MIN_THRESHOLD,
    value: '10000',
    description: 'Minimal balans — bundan past bo\'lsa yangi buyurtma qabul qilinmaydi (so\'m)',
  },
  {
    key: SettingKey.ORDER_CONFIRM_TIMEOUT_MINUTES,
    value: '10',
    description: 'Do\'kon buyurtmani tasdiqlash muddati (daqiqa), keyin avtomatik bekor qilinadi',
  },
  {
    key: SettingKey.ORDER_COURIER_ACCEPT_TIMEOUT_MINUTES,
    value: '5',
    description: 'Kuryer taklifni qabul qilish muddati (daqiqa)',
  },
  {
    key: SettingKey.ORDER_DELIVERY_FEE,
    value: '8000',
    description: 'Kuryer yetkazib berish haqi (so\'m) — buyurtmaga avtomatik qo\'shiladi',
  },
  {
    key: SettingKey.ORDER_MAX_DELIVERY_FEE,
    value: '50000',
    description: 'Maksimal yetkazib berish narxi (so\'m) — noto\'g\'ri kiritishdan himoya',
  },
  {
    key: SettingKey.ORDER_MAX_SUBTOTAL,
    value: '10000000',
    description: 'Maksimal buyurtma summasi (so\'m) — noto\'g\'ri kiritishdan himoya',
  },
];
