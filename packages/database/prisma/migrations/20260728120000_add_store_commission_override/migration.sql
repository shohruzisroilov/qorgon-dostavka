-- ═══════════════════════════════════════════════════════════════════════
--  Do'kon komissiyasi endi HAR BIR DO'KONGA alohida belgilanishi mumkin
--
--  Ilgari komissiya ikki qatlamli edi:
--    SystemSettings.neighborhoodId IS NULL  → global standart
--    SystemSettings.neighborhoodId = <uuid> → mahalla tarifi
--  Ya'ni bitta mahalladagi BARCHA do'konlar bir xil summa to'lardi.
--
--  Endi uchinchi (eng aniq) qatlam qo'shildi:
--    Store.commissionAmount IS NOT NULL → aynan shu do'kon tarifi
--
--  Ustun NULLABLE va standarti `NULL` — shuning uchun MAVJUD do'konlar
--  hech qanday backfill'siz ilgarigidek mahalla tarifida qoladi.
--  Admin maydonni tozalasa, do'kon yana mahalla tarifiga qaytadi.
-- ═══════════════════════════════════════════════════════════════════════

ALTER TABLE "Store" ADD COLUMN "commissionAmount" DECIMAL(14,2);

-- Manfiy komissiya = har buyurtmada do'kon balansiga PUL QO'SHILISHI.
-- Zod ham buni to'sadi, lekin bu pul bilan bog'liq maydon: DB darajasidagi
-- himoya seed, migratsiya yoki qo'lda SQL orqali kirishni ham qamrab oladi.
ALTER TABLE "Store"
  ADD CONSTRAINT "Store_commissionAmount_nonnegative"
  CHECK ("commissionAmount" IS NULL OR "commissionAmount" >= 0);
