# STORE_OWNER — Flow va State Machine

---

## 0. Allaqachon bajarilgan qism

Talablarning 1–5 bandi Invite Codes modulida yozilgan va e2e bilan tekshirilgan:

| Talab | Holat | Qayerda |
|---|---|---|
| 1. Invite Code orqali Store'ga ulanish | ✓ | `POST /invite-codes/redeem` |
| 2. Kod bir martalik | ✓ | compare-and-swap, 4 ta parallel so'rovdan 1 tasi o'tadi |
| 3. Telegram ID ↔ Store bog'lanishi | ✓ | `UserRole.storeId` (unique) |
| 4. STORE_OWNER roli qo'shiladi | ✓ | `UserRole` yaratiladi |
| 5. CUSTOMER + STORE_OWNER birga saqlanadi | ✓ | e2e: `["CUSTOMER","STORE_OWNER"]` |

Ya'ni bu bo'limda **yangi ish yo'q**. Quyidagilar esa yangi.

---

## 1. Ikki xil "faollik" — asosiy tushuncha

Talabda "User status ACTIVE/INACTIVE" deyilgan. Lekin bu yerda **ikkita
mustaqil holat** bor va ularni aralashtirish jiddiy xatoga olib keladi:

```
┌─────────────────────────────────────────────────────────────────┐
│  Store.status  (ADMIN qaror qiladi)                             │
│  ACTIVE   → bu do'kon tizimda ishlashga RUXSAT ETILGAN          │
│  INACTIVE → admin bloklagan (shartnoma tugagan, qoida buzilgan) │
│  Do'konchi buni O'ZGARTIRA OLMAYDI                              │
└─────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────┐
│  Store.isOpen  (DO'KONCHI o'zi boshqaradi)                      │
│  true  → hozir ish vaqti, buyurtma qabul qilyapman              │
│  false → ish tugadi / tanaffus                                   │
│  "Ishni boshlash" va "Ishni tugatish" tugmalari shuni o'zgartiradi│
└─────────────────────────────────────────────────────────────────┘
```

**Nega ajratilgan:** agar bitta maydon bo'lsa, do'konchi ish tugatganda
`INACTIVE` bo'ladi va ertasi kuni o'zini qayta faollashtira oladi —
demak admin bloklagan do'kon ham o'zini qayta yoqib olishi mumkin bo'lardi.
Bu bloklashni ma'nosiz qiladi.

Xuddi shu naqsh kuryerda ham bor: `Courier.status` (admin) va
`Courier.isOnline` (kuryerning smenasi).

**Mijoz do'konni faqat ikkalasi ham to'g'ri bo'lganda ko'radi:**
```sql
WHERE status = 'ACTIVE' AND "isOpen" = true
```

---

## 2. Ish holati state machine

```
                    ┌──────────────────┐
                    │   YOPIQ          │
                    │  isOpen = false  │ ◄─── boshlang'ich holat
                    └────────┬─────────┘
                             │
                    [Ishni boshlash]
                             │
                             ▼
                  ┌──────────────────────┐
                  │  Shartlar tekshiruvi  │
                  └──────────┬───────────┘
                             │
        ┌────────────────────┼────────────────────┐
        │                    │                    │
        ▼                    ▼                    ▼
  Store.status         Balance >=          Egasi biriktirilgan
  === ACTIVE?          minThreshold?       (UserRole.storeId)
        │                    │                    │
     ✗ 403              ✗ 409                  ✗ 403
  STORE_INACTIVE   INSUFFICIENT_BALANCE     OUT_OF_SCOPE
        │                    │                    │
        └────────────────────┴────────────────────┘
                             │ hammasi ✓
                             ▼
                    ┌──────────────────┐
                    │   OCHIQ          │
                    │  isOpen = true   │
                    │  mijozga ko'rinadi│
                    └────────┬─────────┘
                             │
                    [Ishni tugatish]
                             │
                             ▼
                  ┌──────────────────────┐
                  │  Faol buyurtma bormi? │
                  └──────────┬───────────┘
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
         HA → 409 CONFLICT              YO'Q → YOPIQ
    "Avval faol buyurtmalarni
     yakunlang"
```

### Muhim qarorlar

**a) Ish tugatishda faol buyurtma tekshiruvi.**
Do'konchi tasdiqlangan buyurtmani tashlab ketolmaydi — mijoz kutib
qolgan, kuryer yo'lda bo'lishi mumkin. Faqat `PENDING_STORE_CONFIRMATION`
va undan keyingi holatdagi buyurtmalar tugagach yopish mumkin.

**b) Balans yetmasa ish boshlanmaydi (talab bo'yicha).**
Sabab: har tugallangan buyurtmadan komissiya yechiladi. Balans manfiy
bo'lib ketmasligi uchun kirish darvozasida to'xtatamiz. Chegara —
`SystemSettings.balance.min_threshold` (default 10 000 so'm).

**c) Ish davomida balans tugasa nima bo'ladi?**
Do'kon avtomatik yopilmaydi (ish o'rtasida yo'qolib qolish yomon UX),
lekin **yangi buyurtma qabul qila olmaydi** — `POST /orders` da
`INSUFFICIENT_BALANCE` qaytadi. Mavjud buyurtmalarni tugatishi mumkin.

---

## 3. Buyurtma oqimi — do'konchi nuqtai nazaridan

```
   Mijoz buyurtma berdi
            │
            ▼
  ┌─────────────────────────────┐
  │ PENDING_STORE_CONFIRMATION  │  ⏱ timer ketmoqda (10 daq)
  │ "Yangi buyurtma" ekranida    │  🔔 bildirishnoma
  └──────────┬──────────────────┘
             │
      ┌──────┴───────┬─────────────────┐
      │              │                 │
  [Qabul qilish] [Rad etish]    (timer tugadi)
  + narx kiritish     │                 │
      │              ▼                 ▼
      │      REJECTED_BY_STORE   AUTO_CANCELLED
      ▼
  ┌─────────────────────┐
  │ CONFIRMED_BY_STORE  │  ← narx belgilandi, timer to'xtadi
  │ "Kuryer tanlang"     │
  └──────────┬──────────┘
             │
      [Kuryerni tanlash]
             │  faqat: status=ACTIVE + isOnline=true
             │         + shu mahalla + band emas
             ▼
  ┌─────────────────────┐
  │ AWAITING_COURIER    │  🔔 kuryerga taklif
  └──────────┬──────────┘
             │
      ┌──────┴───────┐
      │              │
  kuryer qabul   kuryer rad
      │              │
      ▼              ▼
  COURIER_ASSIGNED   CONFIRMED_BY_STORE  ← boshqa kuryer tanlanadi
      │
      ▼
   PICKED_UP → IN_TRANSIT → DELIVERED → COMPLETED
                                            │
                                            ▼
                              💰 do'kon balansidan komissiya
                                 kuryer balansidan komissiya
                                 (bitta tranzaksiyada)
```

**Do'konchi bajara oladigan o'tishlar** (state machine'da qat'iy belgilangan):

| O'tish | Endpoint | Shart |
|---|---|---|
| `PENDING` → `CONFIRMED_BY_STORE` | `POST /orders/:id/confirm` | narx kiritiladi |
| `PENDING` → `REJECTED_BY_STORE` | `POST /orders/:id/reject` | sabab kiritiladi |
| `CONFIRMED` → `AWAITING_COURIER` | `POST /orders/:id/assign-courier` | kuryer tanlanadi |

Boshqa hech qanday o'tishni do'konchi qila olmaydi — `DELIVERED`,
`COMPLETED`, `AUTO_CANCELLED` unga yopiq (`order-state-machine.ts`
dagi `TRANSITION_ACTORS` matritsasi buni majburlaydi, unit test bilan
tekshirilgan).

---

## 4. Maxfiylik: mijoz telefon raqami

Talabda "Customer telefon raqamini ko'rish" bor. Lekin bu **shaxsiy
ma'lumot**, shuning uchun qat'iy cheklov:

| Kim | Ko'radimi | Qachon |
|---|---|---|
| Do'konchi | ✓ | faqat O'Z do'koniga tushgan buyurtmada |
| Kuryer | ✓ | faqat O'ZIGA tayinlangan buyurtmada |
| Boshqa do'konchi | ✗ | hech qachon |
| SUPER_ADMIN / ADMIN | ✓ | nizolarni hal qilish uchun |

Texnik amalga oshirish: `customerPhone` maydoni `OrderDto` ga
**shartli** qo'shiladi — servis rolni tekshirib, ko'rish huquqi
bo'lmasa `null` qaytaradi. Client'da yashirish YETARLI EMAS
(javob DevTools'da ko'rinadi).

---

## 5. Dashboard tuzilishi

```
┌──────────────────────────────────────┐
│  Test Do'kon              [Mijoz ▾]  │  ← rol almashtirish
│  ● Ochiq                             │
│                                      │
│  ┌────────────────────────────────┐  │
│  │  Balans                        │  │
│  │  47 000 so'm                   │  │
│  │  ⚠ 10 000 dan past bo'lsa       │  │
│  │     buyurtma qabul qilinmaydi   │  │
│  │              [Tarix]           │  │
│  └────────────────────────────────┘  │
│                                      │
│  ┌────────────────────────────────┐  │
│  │  🔔 Yangi buyurtma      ⏱ 08:12│  │
│  │  #483920                       │  │
│  │  2 kg olma, 1 non, 1 l sut     │  │
│  │  📍 Navoiy ko'chasi 12          │  │
│  │  📞 +998 90 123 45 67          │  │
│  │  [Qabul qilish]  [Rad etish]   │  │
│  └────────────────────────────────┘  │
│                                      │
│  ┌────────────────────────────────┐  │
│  │  #483911  Kuryer kutilmoqda    │  │
│  │  Kuryer: Anvar · 50 000 so'm    │  │
│  └────────────────────────────────┘  │
│                                      │
│         [Ishni tugatish]             │
└──────────────────────────────────────┘
```

### Ekran holatlari

| Holat | Ko'rinish |
|---|---|
| Yopiq (`isOpen=false`) | Katta [Ishni boshlash] tugmasi, buyurtmalar ro'yxati xira |
| Balans past | ⚠ banner: "Balansingiz yetarli emas. Mahalla boshqaruvchisiga murojaat qiling." |
| Do'kon bloklangan (`status=INACTIVE`) | 🚫 "Do'koningiz vaqtincha to'xtatilgan" — [Ishni boshlash] yo'q |
| Yangi buyurtma yo'q | 📭 "Yangi buyurtma yo'q" |
| Yuklanmoqda | skeleton kartalar |

---

## 6. Kuryer tanlash ekrani

```
┌──────────────────────────────────────┐
│  ← Kuryer tanlang                    │
│  Buyurtma #483920 · 50 000 so'm      │
│                                      │
│  ┌────────────────────────────────┐  │
│  │ ● Anvar Karimov                │  │
│  │   velosiped · ⭐ 4.8           │  │
│  │   Bo'sh                        │  │
│  │                    [Tanlash]   │  │
│  └────────────────────────────────┘  │
│  ┌────────────────────────────────┐  │
│  │ ● Bobur Aliyev                 │  │
│  │   moped                        │  │
│  │   Band — 1 buyurtma            │  │  ← xira, tanlab bo'lmaydi
│  └────────────────────────────────┘  │
│                                      │
│  📭 Hozir bo'sh kuryer yo'q          │  ← empty state
│     Biroz kuting yoki qayta urining  │
└──────────────────────────────────────┘
```

Ro'yxat filtri (serverda majburiy):
```
Courier.status = 'ACTIVE'        ← admin ruxsati
  AND Courier.isOnline = true     ← kuryer smenada
  AND neighborhoodId = do'kon mahallasi
```

"Band" kuryerlar ko'rsatiladi, lekin tanlab bo'lmaydi — do'konchi
kimlar ishlayotganini bilishi foydali.

---

## 7. Kerak bo'ladigan backend ishlari

| # | Ish | Holat |
|---|---|---|
| 1 | `Store.isOpen` maydoni | ✗ schema delta |
| 2 | `POST /stores/me/open` · `/close` | ✗ |
| 3 | `GET /stores/me` — balans va holat bilan | ✗ |
| 4 | `GET /balances/me` + `/transactions` | ✗ Balance moduli |
| 5 | `GET /couriers` — do'konchi uchun filtrlangan | ✗ Couriers moduli |
| 6 | `POST /orders/:id/assign-courier` | ✗ |
| 7 | `OrderDto` ga `customerName` / `customerPhone` (shartli) | ✗ |
| 8 | `POST /orders` da do'kon `isOpen` va balans tekshiruvi | ✗ |
| 9 | Rol almashtirish (Mijoz rejimiga) | ✓ tayyor |

Frontend esa `apps/mini-app` ichida `features/store-owner/` bo'lib
quriladi — u hali umuman mavjud emas.
