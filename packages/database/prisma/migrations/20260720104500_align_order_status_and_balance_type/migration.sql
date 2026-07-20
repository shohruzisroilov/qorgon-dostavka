-- ═══════════════════════════════════════════════════════════════════════
--  Enum'larni `schema.prisma` bilan moslashtirish
--
--  MUAMMO: `schema.prisma` dagi `OrderStatus` va `BalanceTransactionType`
--  init migratsiyasidan keyin qo'lda o'zgartirilgan, lekin migratsiya
--  yaratilmagan. Natijada `prisma migrate status` "up to date" deb
--  turgan holda, bazadagi enum kod kutgan enum'dan butunlay boshqa edi.
--
--  Ta'siri: statusga tegadigan HAR QANDAY so'rov runtime'da yiqilardi —
--    invalid input value for enum "OrderStatus": "WAITING_FOR_STORE"
--  `order-expiry.job` har 30 soniyada shu xato bilan tugardi, ya'ni
--  buyurtma muddati umuman ishlamayotgan edi.
-- ═══════════════════════════════════════════════════════════════════════

-- ── 1. OrderStatus: 14 qiymat → 8 qiymat ──────────────────────────────
--
--  Eski nomlar holatni ham, SABABINI ham kodlagan
--  (REJECTED_BY_STORE / FAILED_DELIVERY / AUTO_CANCELLED). Yangi sxema
--  ularni bitta `CANCELLED` ga yig'adi — bu `schema.prisma` da
--  allaqachon qabul qilingan qaror, migratsiya faqat uni bajaradi.
--
--  DIQQAT: bu ma'lumot YO'QOTADI. Bekor qilinish sababi endi status'da
--  saqlanmaydi. Sabab kerak bo'lsa, `OrderStatusHistory` dagi eski
--  yozuvlar emas, alohida maydon kerak bo'ladi.

CREATE TYPE "OrderStatus_new" AS ENUM (
  'NEW',
  'WAITING_FOR_STORE',
  'STORE_ACCEPTED',
  'COURIER_SEARCHING',
  'COURIER_ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);

-- Default eski turga bog'langan — ustun turini o'zgartirishdan oldin olib tashlanadi.
ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "Order"
  ALTER COLUMN "status" TYPE "OrderStatus_new"
  USING (
    CASE "status"::text
      WHEN 'CREATED'                    THEN 'NEW'
      WHEN 'PENDING_STORE_CONFIRMATION' THEN 'WAITING_FOR_STORE'
      WHEN 'CONFIRMED_BY_STORE'         THEN 'STORE_ACCEPTED'
      WHEN 'AWAITING_COURIER'           THEN 'COURIER_SEARCHING'
      WHEN 'COURIER_ASSIGNED'           THEN 'COURIER_ASSIGNED'
      WHEN 'PICKED_UP'                  THEN 'IN_PROGRESS'
      WHEN 'IN_TRANSIT'                 THEN 'IN_PROGRESS'
      WHEN 'DELIVERED'                  THEN 'COMPLETED'
      WHEN 'COMPLETED'                  THEN 'COMPLETED'
      -- Barcha bekor qilinish turlari bitta terminal holatga.
      WHEN 'REJECTED_BY_STORE'          THEN 'CANCELLED'
      WHEN 'CANCELLED_BY_CUSTOMER'      THEN 'CANCELLED'
      WHEN 'CANCELLED_BY_ADMIN'         THEN 'CANCELLED'
      WHEN 'FAILED_DELIVERY'            THEN 'CANCELLED'
      WHEN 'AUTO_CANCELLED'             THEN 'CANCELLED'
    END
  )::"OrderStatus_new";

ALTER TABLE "OrderStatusHistory"
  ALTER COLUMN "fromStatus" TYPE "OrderStatus_new"
  USING (
    CASE "fromStatus"::text
      WHEN 'CREATED'                    THEN 'NEW'
      WHEN 'PENDING_STORE_CONFIRMATION' THEN 'WAITING_FOR_STORE'
      WHEN 'CONFIRMED_BY_STORE'         THEN 'STORE_ACCEPTED'
      WHEN 'AWAITING_COURIER'           THEN 'COURIER_SEARCHING'
      WHEN 'COURIER_ASSIGNED'           THEN 'COURIER_ASSIGNED'
      WHEN 'PICKED_UP'                  THEN 'IN_PROGRESS'
      WHEN 'IN_TRANSIT'                 THEN 'IN_PROGRESS'
      WHEN 'DELIVERED'                  THEN 'COMPLETED'
      WHEN 'COMPLETED'                  THEN 'COMPLETED'
      WHEN 'REJECTED_BY_STORE'          THEN 'CANCELLED'
      WHEN 'CANCELLED_BY_CUSTOMER'      THEN 'CANCELLED'
      WHEN 'CANCELLED_BY_ADMIN'         THEN 'CANCELLED'
      WHEN 'FAILED_DELIVERY'            THEN 'CANCELLED'
      WHEN 'AUTO_CANCELLED'             THEN 'CANCELLED'
    END
  )::"OrderStatus_new";

ALTER TABLE "OrderStatusHistory"
  ALTER COLUMN "toStatus" TYPE "OrderStatus_new"
  USING (
    CASE "toStatus"::text
      WHEN 'CREATED'                    THEN 'NEW'
      WHEN 'PENDING_STORE_CONFIRMATION' THEN 'WAITING_FOR_STORE'
      WHEN 'CONFIRMED_BY_STORE'         THEN 'STORE_ACCEPTED'
      WHEN 'AWAITING_COURIER'           THEN 'COURIER_SEARCHING'
      WHEN 'COURIER_ASSIGNED'           THEN 'COURIER_ASSIGNED'
      WHEN 'PICKED_UP'                  THEN 'IN_PROGRESS'
      WHEN 'IN_TRANSIT'                 THEN 'IN_PROGRESS'
      WHEN 'DELIVERED'                  THEN 'COMPLETED'
      WHEN 'COMPLETED'                  THEN 'COMPLETED'
      WHEN 'REJECTED_BY_STORE'          THEN 'CANCELLED'
      WHEN 'CANCELLED_BY_CUSTOMER'      THEN 'CANCELLED'
      WHEN 'CANCELLED_BY_ADMIN'         THEN 'CANCELLED'
      WHEN 'FAILED_DELIVERY'            THEN 'CANCELLED'
      WHEN 'AUTO_CANCELLED'             THEN 'CANCELLED'
    END
  )::"OrderStatus_new";

DROP TYPE "OrderStatus";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";

ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'NEW';

-- ── 2. BalanceTransactionType: 4 ta yangi qiymat ──────────────────────
--
--  Kod `CREDIT` va `ORDER_FEE` ni ishlatadi, admin paneli esa
--  `ADMIN_ADJUSTMENT` ni taklif qiladi — uchalasi ham bazada yo'q edi,
--  ya'ni balansni qo'lda o'zgartirish har safar yiqilardi.
--
--  Tur qaytadan yaratiladi (ADD VALUE emas): `schema.prisma` dagi
--  tartib boshqacha va `ADD VALUE` uni takrorlay olmaydi. Prisma
--  keyinchalik `migrate diff` da farq ko'rmasligi uchun tartib aynan
--  mos bo'lishi kerak.

CREATE TYPE "BalanceTransactionType_new" AS ENUM (
  'CREDIT',
  'DEBIT',
  'ORDER_FEE',
  'ADMIN_ADJUSTMENT',
  'TOPUP',
  'COMMISSION_DEDUCTION',
  'ADJUSTMENT',
  'REFUND'
);

ALTER TABLE "BalanceTransaction"
  ALTER COLUMN "type" TYPE "BalanceTransactionType_new"
  USING ("type"::text::"BalanceTransactionType_new");

DROP TYPE "BalanceTransactionType";
ALTER TYPE "BalanceTransactionType_new" RENAME TO "BalanceTransactionType";
