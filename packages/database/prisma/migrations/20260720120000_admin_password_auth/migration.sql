-- ═══════════════════════════════════════════════════════════════════════
--  Admin sayti uchun login/parol autentifikatsiyasi
--
--  Ilgari yagona kirish usuli Telegram `initData` edi — u faqat Mini App
--  ichida mavjud. Admin paneli alohida saytga (admin.<domen>) chiqarilgani
--  uchun u yerda Telegram yo'q va boshqa usul kerak.
--
--  `telegramId` endi IXTIYORIY: faqat saytdan kiradigan admin Telegram
--  hisobiga ega bo'lmasligi mumkin. Postgres unique cheklovda NULL'larni
--  farqli deb bilgani uchun bir nechta admin `telegramId = NULL` bilan
--  yonma-yon tura oladi — bu aynan kerakli xatti-harakat.
-- ═══════════════════════════════════════════════════════════════════════

ALTER TABLE "User" ALTER COLUMN "telegramId" DROP NOT NULL;

ALTER TABLE "User" ADD COLUMN "username"     TEXT;
ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- Yaxlitlik: parol xeshi bo'lgan hisobda login ham bo'lishi SHART va
-- aksincha. Yarim to'ldirilgan hisob kirish mumkin bo'lmagan yoki
-- parolsiz hisob degani — ikkalasi ham jimgina buziladigan holat.
ALTER TABLE "User" ADD CONSTRAINT "User_web_credentials_complete"
  CHECK (("username" IS NULL) = ("passwordHash" IS NULL));

-- Har bir hisobda kamida bitta kirish usuli bo'lishi kerak.
ALTER TABLE "User" ADD CONSTRAINT "User_has_login_method"
  CHECK ("telegramId" IS NOT NULL OR "username" IS NOT NULL);
