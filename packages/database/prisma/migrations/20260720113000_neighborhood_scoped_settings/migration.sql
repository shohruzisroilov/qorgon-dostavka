-- ═══════════════════════════════════════════════════════════════════════
--  Sozlamalar mahalla darajasiga chiqarildi
--
--  TALAB: "timer super admin tomonidan necha minut chiqishi belgilanadi",
--  "balansidan qancha yechishni ham super admin belgilaydi".
--
--  Ilgari `SystemSettings.key` global `@unique` edi — ya'ni komissiya va
--  timer BUTUN TIZIM uchun bitta. Bir mahalla super admini uni
--  o'zgartirsa, barcha mahallalarga ta'sir qilardi. Aynan shu sababdan
--  backend `SETTINGS_MANAGE` ni faqat ADMIN'ga bergan va super admin
--  sozlamalarni umuman ocholmasdi.
--
--  YECHIM: ikki qatlam.
--    neighborhoodId IS NULL  → global standart (ADMIN belgilaydi)
--    neighborhoodId = <uuid> → shu mahalla qiymati (SUPER_ADMIN)
--
--  O'qishda avval mahalla qatori, topilmasa global. Shu sababli
--  MAVJUD 7 ta qator o'z joyida qoladi va standart bo'lib xizmat
--  qiladi — hech qanday ma'lumot yo'qolmaydi va yangi mahalla
--  hech narsa sozlamasdan ishlay boshlaydi.
-- ═══════════════════════════════════════════════════════════════════════

ALTER TABLE "SystemSettings" ADD COLUMN "neighborhoodId" UUID;

ALTER TABLE "SystemSettings"
  ADD CONSTRAINT "SystemSettings_neighborhoodId_fkey"
  FOREIGN KEY ("neighborhoodId") REFERENCES "Neighborhood"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Eski global unique cheklovi olib tashlanadi: endi bitta kalit
-- har mahallada bir martadan uchrashi mumkin.
DROP INDEX IF EXISTS "SystemSettings_key_key";

CREATE UNIQUE INDEX "SystemSettings_key_neighborhoodId_key"
  ON "SystemSettings"("key", "neighborhoodId");

-- Postgres unique cheklovda NULL'larni BIR-BIRIDAN FARQLI hisoblaydi,
-- ya'ni yuqoridagi indeks global qatorlar (neighborhoodId IS NULL)
-- takrorlanishini to'smaydi: bitta kalit uchun ikkita global qiymat
-- paydo bo'lishi mumkin edi va qaysi biri o'qilishi tasodifga bog'liq
-- bo'lardi. Qisman indeks shuni yopadi.
CREATE UNIQUE INDEX "SystemSettings_key_global_key"
  ON "SystemSettings"("key")
  WHERE "neighborhoodId" IS NULL;

CREATE INDEX "SystemSettings_neighborhoodId_idx"
  ON "SystemSettings"("neighborhoodId");
