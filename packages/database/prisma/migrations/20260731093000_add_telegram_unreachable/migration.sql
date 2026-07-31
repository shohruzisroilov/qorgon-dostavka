-- ═══════════════════════════════════════════════════════════════════════
--  "Bu odamga bot xabari YETIB BORMAYAPTI" holatini ko'rinadigan qilish
--
--  Muammo: do'konchi botni bloklasa yoki hech qachon `/start` bosmagan
--  bo'lsa, `sendMessage` 403 bilan qaytadi. Kod bu javobni jimgina
--  yutardi — natijada do'konchi yangi buyurtmadan behabar qolar, buni
--  esa NA do'konchi, NA admin bilardi. Xato "hech narsa bo'lmagan"dek
--  ko'rinardi.
--
--  Endi har muvaffaqiyatsiz yuborish shu ustunlarga yoziladi va admin
--  panelida ogohlantirish bo'lib chiqadi.
--
--  Nega `isBlocked` ga qo'shib yubormadik: u ADMIN qo'ygan chetlatish,
--  bu esa FOYDALANUVCHI tomonidagi holat. Bittasini ikkinchisi bilan
--  aralashtirsak, botni bloklagan do'konchi tizimdan ham chiqib ketardi.
-- ═══════════════════════════════════════════════════════════════════════

-- Ikkalasi ham NULLABLE va standarti `NULL` ("aloqa joyida") — mavjud
-- foydalanuvchilar backfill'siz to'g'ri holatda qoladi.
ALTER TABLE "User" ADD COLUMN "telegramUnreachableAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "telegramUnreachableReason" TEXT;

-- Ro'yxat har doim "NOT NULL bo'lganlar" bo'yicha o'qiladi va u kichik
-- qism — to'liq skanerdan qochamiz.
CREATE INDEX "User_telegramUnreachableAt_idx" ON "User"("telegramUnreachableAt");
