-- Data integrity constraint'lari.
--
-- Bular Prisma schema tilida ifodalanmaydi, shuning uchun qo'lda yoziladi.
-- Bu migration `prisma migrate dev` yaratgan boshlang'ich migration'dan
-- KEYIN ishga tushishi kerak.
--
-- Nega application darajasida emas, DB darajasida: application kodida
-- bug bo'lsa yoki kimdir to'g'ridan-to'g'ri SQL yozsa, DB constraint'i
-- baribir ushlaydi. Bu — oxirgi himoya chizig'i.

-- ─────────────────────────────────────────────────────────────────────
-- 1. Balance — aynan bitta egaga tegishli (XOR)
-- ─────────────────────────────────────────────────────────────────────
-- Balans yo do'konga, yo kuryerga tegishli. Ikkalasi ham to'ldirilsa —
-- qaysi biridan komissiya yechilishi noaniq bo'lib qoladi.
ALTER TABLE "Balance"
  ADD CONSTRAINT "balance_owner_xor"
  CHECK (("storeId" IS NOT NULL) <> ("courierId" IS NOT NULL));

-- ─────────────────────────────────────────────────────────────────────
-- 2. InviteCode — aynan bitta maqsadga tegishli (XOR)
-- ─────────────────────────────────────────────────────────────────────
ALTER TABLE "InviteCode"
  ADD CONSTRAINT "invite_code_target_xor"
  CHECK (("storeId" IS NOT NULL) <> ("courierId" IS NOT NULL));

-- InviteCode.type maydoni to'ldirilgan maydonga mos kelishi kerak.
-- Aks holda type=COURIER bo'lgan kod storeId'ga ishora qilishi mumkin.
ALTER TABLE "InviteCode"
  ADD CONSTRAINT "invite_code_type_matches_target"
  CHECK (
    ("type" = 'STORE_OWNER' AND "storeId" IS NOT NULL) OR
    ("type" = 'COURIER'     AND "courierId" IS NOT NULL)
  );

-- ─────────────────────────────────────────────────────────────────────
-- 3. Order.orderCode — aynan 6 ta raqam (biznes qoida #16)
-- ─────────────────────────────────────────────────────────────────────
-- Char(6) uzunlikni kafolatlaydi, lekin "ABC123" ham 6 belgi.
-- Regex faqat raqamlarni majburlaydi.
ALTER TABLE "Order"
  ADD CONSTRAINT "order_code_format"
  CHECK ("orderCode" ~ '^[0-9]{6}$');

-- ─────────────────────────────────────────────────────────────────────
-- 4. Moliyaviy qiymatlar
-- ─────────────────────────────────────────────────────────────────────
-- Tranzaksiya summasi har doim musbat. Ishorani `direction` (CREDIT/DEBIT)
-- belgilaydi. Manfiy `amount` + `DEBIT` ikki marta inkor qilib, balansni
-- noto'g'ri oshirib yuborishi mumkin edi.
ALTER TABLE "BalanceTransaction"
  ADD CONSTRAINT "balance_transaction_amount_positive"
  CHECK ("amount" > 0);

-- Buyurtma summalari manfiy bo'la olmaydi.
ALTER TABLE "Order"
  ADD CONSTRAINT "order_amounts_non_negative"
  CHECK ("subtotalAmount" >= 0 AND "deliveryFee" >= 0 AND "totalAmount" >= 0);

-- totalAmount izchilligi: u har doim ikkita qismning yig'indisi.
-- Bu servis qatlamidagi hisoblash xatosini DB darajasida ushlaydi.
ALTER TABLE "Order"
  ADD CONSTRAINT "order_total_is_sum"
  CHECK ("totalAmount" = "subtotalAmount" + "deliveryFee");

-- ─────────────────────────────────────────────────────────────────────
-- 5. UserRole — global rollar uchun partial unique index
-- ─────────────────────────────────────────────────────────────────────
-- Prisma'dagi @@unique([userId, roleId, neighborhoodId]) yetarli EMAS:
-- Postgres unique constraint'da NULL'larni "bir-biriga teng emas" deb
-- hisoblaydi. Ya'ni neighborhoodId=NULL bo'lgan (ADMIN, CUSTOMER) rollar
-- bitta userga bir necha marta biriktirilib qolishi mumkin.
--
-- Partial unique index bu teshikni yopadi.
CREATE UNIQUE INDEX "user_role_unique_global"
  ON "UserRole" ("userId", "roleId")
  WHERE "neighborhoodId" IS NULL;

-- ─────────────────────────────────────────────────────────────────────
-- 6. Mahallaga bog'lanishi shart bo'lgan rollar
-- ─────────────────────────────────────────────────────────────────────
-- STORE_OWNER / COURIER / SUPER_ADMIN — har doim mahallaga bog'langan.
-- Bu tekshiruv `Role` jadvaliga join talab qilgani uchun CHECK bilan
-- ifodalanmaydi (CHECK boshqa jadvalga murojaat qila olmaydi), shuning
-- uchun trigger ishlatiladi.
CREATE OR REPLACE FUNCTION check_user_role_neighborhood()
RETURNS TRIGGER AS $$
DECLARE
  role_name TEXT;
BEGIN
  SELECT "name"::TEXT INTO role_name FROM "Role" WHERE "id" = NEW."roleId";

  IF role_name IN ('STORE_OWNER', 'COURIER', 'SUPER_ADMIN')
     AND NEW."neighborhoodId" IS NULL THEN
    RAISE EXCEPTION '% roli uchun neighborhoodId majburiy', role_name;
  END IF;

  IF role_name = 'ADMIN' AND NEW."neighborhoodId" IS NOT NULL THEN
    RAISE EXCEPTION 'ADMIN roli global — neighborhoodId bo''sh bo''lishi kerak';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER user_role_neighborhood_check
  BEFORE INSERT OR UPDATE ON "UserRole"
  FOR EACH ROW EXECUTE FUNCTION check_user_role_neighborhood();
