-- Kuryer yetkazib berish haqi sozlamasi (global standart).
-- Mavjud bazalarda bu qator yo'q — busiz markReadyByStore "Tizim
-- sozlanmagan" xatosini beradi. Faqat global qator (neighborhoodId IS NULL)
-- qo'shiladi; SUPER_ADMIN keyin o'z mahallasi uchun ustidan yozadi.
INSERT INTO "SystemSettings" ("id", "key", "neighborhoodId", "value", "description", "createdAt", "updatedAt")
SELECT gen_random_uuid(), 'order.delivery_fee', NULL, '8000',
       'Kuryer yetkazib berish haqi (so''m) — buyurtmaga avtomatik qo''shiladi',
       now(), now()
WHERE NOT EXISTS (
  SELECT 1 FROM "SystemSettings" WHERE "key" = 'order.delivery_fee' AND "neighborhoodId" IS NULL
);
