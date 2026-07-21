-- Bitta foydalanuvchi — bitta rol.
--
-- Ilgari User bir nechta UserRole'ga ega bo'la olardi va `activeUserRoleId`
-- ular orasidan birini "faol" deb belgilardi. Endi har bir userda aynan
-- bitta UserRole bo'ladi, shuning uchun tanlov ham, uni saqlaydigan ustun
-- ham keraksiz.

-- ─────────────────────────────────────────────────────────────────────
-- 1. activeUserRoleId ustunini olib tashlash
-- ─────────────────────────────────────────────────────────────────────
-- Ustun bilan birga unga bog'liq unique indeks ham avtomatik tushadi.
ALTER TABLE "User" DROP CONSTRAINT "User_activeUserRoleId_fkey";
ALTER TABLE "User" DROP COLUMN "activeUserRoleId";

-- ─────────────────────────────────────────────────────────────────────
-- 2. Mavjud ma'lumotni bitta rolga qisqartirish
-- ─────────────────────────────────────────────────────────────────────
-- Unique indeks qo'yishdan OLDIN bajarilishi shart, aks holda bir nechta
-- rolga ega mavjud userlar migratsiyani yiqitadi.
--
-- Har bir userdan ENG YUQORI huquqli rol qoldiriladi. Bu ataylab: rolni
-- pasaytirish odamni ishdan to'xtatib qo'yardi (kuryer buyurtmalarini
-- ko'ra olmay qolardi), oshirish esa hech kimni bloklamaydi. Teng
-- huquqlilar orasida eng eskisi — u haqiqiy, ishlayotgan biriktirma
-- bo'lish ehtimoli yuqoriroq.
DELETE FROM "UserRole"
WHERE "id" NOT IN (
  SELECT DISTINCT ON (ur."userId") ur."id"
  FROM "UserRole" ur
  JOIN "Role" r ON r."id" = ur."roleId"
  ORDER BY
    ur."userId",
    CASE r."name"::TEXT
      WHEN 'ADMIN'       THEN 1
      WHEN 'SUPER_ADMIN' THEN 2
      WHEN 'STORE_OWNER' THEN 3
      WHEN 'COURIER'     THEN 4
      ELSE 5  -- CUSTOMER
    END,
    ur."createdAt"
);

-- ─────────────────────────────────────────────────────────────────────
-- 3. Eski indekslarni almashtirish
-- ─────────────────────────────────────────────────────────────────────
-- `user_role_unique_global` (userId, roleId) WHERE neighborhoodId IS NULL
-- va `UserRole_userId_roleId_neighborhoodId_key` — ikkalasi ham "bitta
-- userda bitta rol bir marta" degan zaif kafolatni berardi. `userId`
-- bo'yicha to'liq unique ularni butunlay qamrab oladi.
DROP INDEX "user_role_unique_global";
DROP INDEX "UserRole_userId_roleId_neighborhoodId_key";

-- Alohida `userId` indeksi ham keraksiz: unique indeksning o'zi
-- qidiruvda ishlatiladi.
DROP INDEX "UserRole_userId_idx";

CREATE UNIQUE INDEX "UserRole_userId_key" ON "UserRole"("userId");
