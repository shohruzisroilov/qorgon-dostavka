import { z } from 'zod';
import { OrderStatus, RoleName, StoreStatus } from '@qorgon/types';
import { paginationQuerySchema } from './pagination.schema';
import { normalizePhone } from '../format';
import { UZ_PHONE_MESSAGE, checkUzPhone } from '../phone';

// ═══════════════════════════════════════════════════════════════════
// Umumiy maydonlar
// ═══════════════════════════════════════════════════════════════════

/**
 * O'zbekiston mobil telefon raqami.
 *
 * Tekshiruv qoidalari (operator kodlari, takrorlanuvchi raqamlar)
 * `../phone.ts` da — client formalari ham AYNAN o'shani ishlatadi,
 * shuning uchun maydon tagidagi xato matni server javobi bilan
 * bir xil bo'ladi.
 *
 * `superRefine` `transform` dan OLDIN turadi: tekshiruv xom qiymat
 * ustida bajarilsin, chunki normallashtirish chala raqamni bo'sh
 * satrga aylantiradi va "to'liq emas" xabari yo'qolardi.
 *
 * Normallashtirish nega kerak: foydalanuvchi bo'shliq, qavs yoki
 * chiziqcha bilan kiritishi mumkin ("+998 90 123-45-67"), Telegram
 * `requestContact()` esa "+" siz qaytarishi mumkin. Bazaga har doim
 * yagona shakl — `+998901234567` — yoziladi.
 */
export const phoneNumberSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const problem = checkUzPhone(value);
    if (problem) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: UZ_PHONE_MESSAGE[problem] });
    }
  })
  .transform((value) => normalizePhone(value));

export const firstNameSchema = z
  .string()
  .trim()
  .min(1, 'Ism kiritilishi shart')
  .max(128, 'Ism juda uzun');

export const lastNameSchema = z.string().trim().max(128, 'Familiya juda uzun');

// ═══════════════════════════════════════════════════════════════════
// Neighborhoods
// ═══════════════════════════════════════════════════════════════════

export const listNeighborhoodsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  isActive: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
});

export type ListNeighborhoodsQuery = z.infer<typeof listNeighborhoodsQuerySchema>;

export const NEIGHBORHOOD_SORT_FIELDS = ['name', 'createdAt'] as const;

// ═══════════════════════════════════════════════════════════════════
// Users — onboarding
// ═══════════════════════════════════════════════════════════════════

/**
 * Profil yangilash (onboarding va keyingi tahrirlar).
 *
 * Barcha maydonlar ixtiyoriy — onboarding qadamma-qadam ham, bir
 * so'rovda ham yuborilishi mumkin. Lekin kamida bittasi bo'lishi shart,
 * aks holda bo'sh `PATCH` bekorga DB yozuvi qilardi.
 */
export const updateMyProfileSchema = z
  .object({
    firstName: firstNameSchema.optional(),
    lastName: lastNameSchema.nullable().optional(),
    phoneNumber: phoneNumberSchema.optional(),
    /**
     * Mijozning mahallasi. `UserRole.neighborhoodId` ni yangilaydi.
     * Do'konlar ro'yxati va buyurtma qamrovi shunga bog'liq.
     */
    neighborhoodId: z.string().uuid('Mahallani tanlang').optional(),
  })
  .refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    'Kamida bitta maydon yuborilishi kerak',
  );

export type UpdateMyProfileInput = z.infer<typeof updateMyProfileSchema>;

// ═══════════════════════════════════════════════════════════════════
// Stores
// ═══════════════════════════════════════════════════════════════════

/**
 * Kuryerlar ro'yxati — ADMIN paneli uchun.
 *
 * Do'konchining "kuryer biriktirish" oynasidan FARQ qiladi: u yerda
 * faqat faol va onlayn kuryerlar kerak, bu yerda esa boshqarish uchun
 * BARCHASI, jumladan bloklanganlar ham.
 *
 * Ilgari ikkalasi bitta funksiyani ishlatardi va u `status: ACTIVE`
 * ni qattiq yozgan edi — natijada bloklangan kuryer admin ro'yxatidan
 * butunlay yo'qolib, uni blokdan ochishning iloji qolmasdi.
 */
/**
 * Foydalanuvchi rollari ro'yxati (admin panellari uchun).
 *
 * Bu FOYDALANUVCHILAR emas, ROL BIRIKTIRMALARI ro'yxati: bitta odam
 * ham do'kon egasi, ham kuryer bo'lsa, ikki qator bo'lib chiqadi.
 */
/** Tizimdagi BARCHA foydalanuvchilar (faqat global ADMIN). */
export const listAllUsersQuerySchema = paginationQuerySchema.extend({
  /** Ism, familiya, Telegram username, telefon yoki sayt logini. */
  search: z.string().trim().max(100).optional(),
  isBlocked: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
  /**
   * Rol bo'yicha filtr. Berilsa, faqat shu rolga ega foydalanuvchilar
   * qaytadi — sahifalash ham AYNAN shu ro'yxat bo'yicha hisoblanadi.
   * "Super Adminlar" tab'i buni `SUPER_ADMIN` bilan chaqiradi, aks holda
   * u barcha foydalanuvchilardan atigi bir nechtasini ko'rsatib qolardi.
   */
  role: z.nativeEnum(RoleName).optional(),
});

export type ListAllUsersQuery = z.infer<typeof listAllUsersQuerySchema>;

export const listUserRolesQuerySchema = paginationQuerySchema.extend({
  /** Ism, familiya yoki Telegram username bo'yicha. */
  search: z.string().trim().max(100).optional(),
  roleName: z
    .enum(['CUSTOMER', 'STORE_OWNER', 'COURIER', 'SUPER_ADMIN', 'ADMIN'])
    .optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

export type ListUserRolesQuery = z.infer<typeof listUserRolesQuerySchema>;

export const listCouriersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  isOnline: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
});

export type ListCouriersQuery = z.infer<typeof listCouriersQuerySchema>;

export const listStoresQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  /** Faqat admin rollari uchun ta'sirli. */
  status: z.enum([StoreStatus.ACTIVE, StoreStatus.INACTIVE]).optional(),
  isOpen: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
  neighborhoodId: z.string().uuid().optional(),
});

export type ListStoresQuery = z.infer<typeof listStoresQuerySchema>;

export const STORE_SORT_FIELDS = ['name', 'createdAt'] as const;

// ═══════════════════════════════════════════════════════════════════
// Orders
// ═══════════════════════════════════════════════════════════════════

/**
 * Buyurtma yaratish.
 *
 * DIQQAT — bu yerda YO'Q va ataylab yo'q:
 *   customerId      → auth kontekstidan (aks holda birov boshqa nomdan buyurtma berardi)
 *   neighborhoodId  → mijoz rolidan (client tanlay olmaydi)
 *   orderCode       → server generatsiya qiladi
 *   status          → server belgilaydi
 *   subtotalAmount  → do'konchi tasdiqlashda kiritadi
 *   expiresAt       → server sozlamadan hisoblaydi
 */
/**
 * Buyurtma yaratish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega mahsulot ro'yxati YO'Q
 *
 *  Bu katalogli do'kon emas. Mijoz nima olishini va summani do'kon
 *  bilan TELEFONDA kelishadi — ilova faqat "shu mijozdan zayavka keldi"
 *  degan signalni yetkazadi va aloqa ma'lumotini beradi.
 *
 *  Shuning uchun `customerNote` IXTIYORIY: ilgari u majburiy edi
 *  ("Nima kerakligini yozing"), ya'ni mijozni amalda ishlatilmaydigan
 *  matn yozishga majburlardi.
 *
 *  `deliveryAddress` esa majburiy bo'lib qoladi — uni kuryer ilovada
 *  ko'rishi kerak, telefonda qayta so'rab yurmasligi uchun.
 * ══════════════════════════════════════════════════════════════════════
 */
export const createOrderSchema = z.object({
  storeId: z.string().uuid('Do\'kon tanlanishi kerak'),
  deliveryAddress: z
    .string()
    .trim()
    .max(500, 'Manzil juda uzun')
    .optional(),
  customerNote: z
    .string()
    .trim()
    .max(1000, 'Matn juda uzun')
    // Bo'sh satr `undefined` ga aylanadi — DB'da bo'sh string emas,
    // `null` saqlansin. Aks holda "izoh bormi?" tekshiruvi hamma
    // joyda `note && note.trim()` bo'lib ketardi.
    .transform((v) => v || undefined)
    .optional(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

/**
 * Do'konchi tasdiqlashi.
 *
 * Summa NOL bo'lishi mumkin va bu odatiy holat: do'konchi narxni
 * mijoz bilan telefonda kelishadi, ilovaga esa hech narsa kiritmaydi.
 * Ilgari bu yerda `> 0` talabi bor edi va u tasdiqlashni butunlay
 * to'sib qo'yardi.
 */
export const confirmOrderSchema = z.object({
  subtotalAmount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Summa musbat son bo\'lishi kerak')
    .default('0'),
  deliveryFee: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Yetkazish narxi musbat son bo\'lishi kerak')
    .default('0'),
});

export type ConfirmOrderInput = z.infer<typeof confirmOrderSchema>;

/**
 * Buyurtma tayyor — kuryer chaqirish.
 *
 * `subtotalAmount` — mahsulot summasi. Birinchi chaqirishda MAJBURIY
 * (do'konchi mijoz bilan kelishgach kiritadi). Kuryer topilmay buyurtma
 * qaytgan bo'lsa (qayta chaqirish), summa allaqachon kiritilgan —
 * shuning uchun ixtiyoriy. Kuryer xizmat haqi bu yerda YO'Q: uni
 * SUPER_ADMIN sozlamada belgilaydi.
 */
export const markReadyOrderSchema = z.object({
  subtotalAmount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Summa musbat son bo\'lishi kerak')
    .optional(),
});

export type MarkReadyOrderInput = z.infer<typeof markReadyOrderSchema>;

export const updateSubtotalOrderSchema = z.object({
  subtotalAmount: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, 'Summa musbat son bo\'lishi kerak'),
});

export type UpdateSubtotalOrderInput = z.infer<typeof updateSubtotalOrderSchema>;

export const rejectOrderSchema = z.object({
  reason: z.string().trim().min(1, 'Sababni ko\'rsating').max(500),
});

export type RejectOrderInput = z.infer<typeof rejectOrderSchema>;

export const listOrdersQuerySchema = paginationQuerySchema.extend({
  /**
   * Buyurtma kodi yoki mijoz ismi bo'yicha qidiruv.
   *
   * Admin panelida asosiy foydalanish holati: mijoz qo'ng'iroq qilib
   * "#483920" deydi va operator uni darhol topishi kerak. Kod
   * bo'yicha qidiruv ANIQ mos kelish emas, "boshlanadi" bo'yicha —
   * odam odatda oxirgi raqamni eslamaydi.
   */
  search: z.string().trim().max(100).optional(),
  status: z.enum(Object.values(OrderStatus) as [string, ...string[]]).optional(),
  /** `active=true` — faqat tugallanmagan buyurtmalar (Mini App bosh ekrani uchun). */
  active: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
  storeId: z.string().uuid().optional(),
  courierId: z.string().uuid().optional(),
  neighborhoodId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const ORDER_SORT_FIELDS = ['createdAt', 'status'] as const;

/** 6 xonali kod bo'yicha qidirish. */
export const orderCodeParamSchema = z.object({
  orderCode: z.string().regex(/^\d{6}$/, 'Buyurtma kodi 6 ta raqamdan iborat'),
});

export const assignCourierSchema = z.object({
  courierId: z.string().uuid('Kuryer tanlanishi kerak'),
});

export type AssignCourierInput = z.infer<typeof assignCourierSchema>;

export const createOrderReviewSchema = z.object({
  rating: z
    .number({ required_error: 'Baho qo\'yilishi shart' })
    .int('Baho butun son bo\'lishi kerak')
    .min(1, 'Minimal baho 1')
    .max(5, 'Maksimal baho 5'),
  comment: z
    .string()
    .trim()
    .max(1000, 'Izoh juda uzun')
    .transform((v) => v || undefined)
    .optional(),
});

export type CreateOrderReviewInput = z.infer<typeof createOrderReviewSchema>;
