# CUSTOMER — Telegram Mini App UI/UX Flow

Bu hujjat Mini App'ning CUSTOMER qismini belgilaydi va u talab qiladigan
API'larni aniqlaydi. Kod shu hujjatga ergashadi.

---

## 0. Qabul qilingan qarorlar

| Qaror | Tanlov |
|---|---|
| Mijoz mahallasi | Onboarding'da tanlaydi → `UserRole.neighborhoodId` |
| Timer tugashi | Server avtomatik `AUTO_CANCELLED` qiladi (fon vazifasi) |
| Buyurtma tarkibi | Katalogsiz — matnli tavsif, narxni do'konchi belgilaydi |
| Komissiya | Qat'iy summa (mijozga ko'rinmaydi) |

> **Status nomi haqida.** Spetsifikatsiyada `WAITING_FOR_STORE` yozilgan.
> Schema'da esa `PENDING_STORE_CONFIRMATION` — ma'nosi aynan bir xil, lekin
> u allaqachon migration qilingan va API contract'da hujjatlashtirilgan.
> Qayta nomlash mumkin (bitta `ALTER TYPE ... RENAME VALUE`), lekin
> funksional foyda bermaydi. **Hozircha `PENDING_STORE_CONFIRMATION`
> qoldirildi** — agar nom muhim bo'lsa, ayting, o'zgartiraman.

---

## 1. Onboarding oqimi

### Asosiy tamoyil: Telegram bergan narsani qayta so'ramaslik

`initData` ichida `first_name`, `last_name`, `username` allaqachon bor.
Ularni bo'sh forma sifatida ko'rsatish — foydalanuvchi vaqtini o'g'irlash.
Shuning uchun ism **oldindan to'ldirilgan** holda keladi, mijoz faqat
tasdiqlaydi yoki tahrirlaydi.

### Uch qadam

```
┌─ 1/3 ─────────────────────┐   ┌─ 2/3 ─────────────────────┐   ┌─ 3/3 ─────────────────────┐
│  Xush kelibsiz!            │   │  Telefon raqamingiz        │   │  Mahallangiz               │
│                            │   │                            │   │                            │
│  Ismingiz                  │   │  ┌──────────────────────┐  │   │  ○ Test Mahalla            │
│  ┌──────────────────────┐  │   │  │ +998 __ ___ __ __    │  │   │  ● Chilonzor               │
│  │ Shohruz              │  │   │  └──────────────────────┘  │   │  ○ Yunusobod               │
│  └──────────────────────┘  │   │                            │   │  ○ Sergeli                 │
│  ↑ Telegram'dan olindi     │   │  ┌──────────────────────┐  │   │                            │
│                            │   │  │ 📱 Telegram'dan olish │  │   │  Keyinchalik o'zgartirish  │
│  Familiya (ixtiyoriy)      │   │  └──────────────────────┘  │   │  uchun admin bilan          │
│  ┌──────────────────────┐  │   │                            │   │  bog'laning.                │
│  │ Isroilov             │  │   │  Do'kon va kuryer siz      │   │                            │
│  └──────────────────────┘  │   │  bilan shu raqam orqali    │   │                            │
│                            │   │  bog'lanadi.               │   │                            │
│         [Davom etish]      │   │         [Davom etish]      │   │         [Boshlash]         │
└────────────────────────────┘   └────────────────────────────┘   └────────────────────────────┘
```

**2-qadam tafsiloti:** Telegram `requestContact()` API'si mavjud — mijoz
bitta bosishda raqamini ulashadi. Qo'lda kiritish ham qoldiriladi (mijoz
ulashishni rad etsa yoki boshqa raqam bermoqchi bo'lsa).

**3-qadam tafsiloti:** mahalla ro'yxati `GET /neighborhoods?isActive=true`
dan keladi. Ro'yxat qisqa (o'nlab), shuning uchun qidiruv shart emas —
oddiy radio ro'yxat. 20 tadan oshsa qidiruv qo'shiladi.

### Onboarding qachon ko'rsatiladi?

```
Mini App ochildi
      │
      ▼
POST /auth/telegram  →  { user, roles[], activeRole }
      │
      ▼
GET /users/me  →  { phoneNumber, ... }
      │
      ├─ phoneNumber === null           ─┐
      ├─ activeRole.neighborhoodId === null ─┼─► ONBOARDING
      │                                   ─┘
      └─ ikkalasi ham to'ldirilgan  ──────────► BOSH SAHIFA
```

**Talab #2 ("keyingi kirishlarda qayta so'ralmasin") shu tekshiruv bilan
bajariladi** — hech qanday `localStorage` flag ishlatilmaydi. Sabab:
`localStorage` Telegram webview'da tozalanishi mumkin, va u client
tomonidagi holat — u haqiqat manbai bo'la olmaydi. Haqiqat manbai — DB.

---

## 2. Sahifa strukturasi

```
/                        Bosh sahifa — do'konlar ro'yxati
/onboarding              3 qadamli sozlash (shartli redirect)
/stores/:storeId         Do'kon sahifasi + "Buyurtma berish" tugmasi
/orders/new?storeId=     Buyurtma yaratish formasi
/orders/:orderId         Buyurtma holati (timer, kod, status)
/orders                  Buyurtmalar tarixi
/profile                 Profil (ism, telefon, mahalla)
```

Routing — `react-router-dom`. Telegram'ning `BackButton` API'si
router'ning `navigate(-1)` bilan bog'lanadi (Telegram'da alohida
"orqaga" tugmasi bor, uni e'tiborsiz qoldirish UX buzilishi bo'lardi).

---

## 3. Komponent strukturasi

```
app/
  providers/
    QueryProvider.tsx        TanStack Query client
    TelegramProvider.tsx     WebApp SDK, theme, BackButton, MainButton
    AuthProvider.tsx         session, activeRole, permissions
  router.tsx
  guards/
    RequireOnboarding.tsx    profil to'liq emasmi → /onboarding

features/customer/
  onboarding/
    OnboardingPage.tsx
    steps/StepName.tsx  StepPhone.tsx  StepNeighborhood.tsx
    useOnboarding.ts         qadam holati + yakuniy submit

  stores/
    StoreListPage.tsx
    StoreCard.tsx            nom, kategoriya, ochiq/yopiq
    StoreDetailPage.tsx
    useStores.ts

  orders/
    CreateOrderPage.tsx
    OrderForm.tsx            manzil + tavsif
    OrderStatusPage.tsx
    OrderTimer.tsx           ⏱ orqaga sanash
    OrderCodeBadge.tsx       6 xonali kod
    OrderStatusStepper.tsx   vizual bosqichlar
    OrderHistoryPage.tsx
    OrderCard.tsx
    useOrders.ts

  profile/
    ProfilePage.tsx

shared/
  components/
    LoadingState.tsx  EmptyState.tsx  ErrorState.tsx
    PhoneInput.tsx    CallButton.tsx
  hooks/
    useCountdown.ts
  lib/
    api-client.ts  telegram.ts  socket.ts
```

---

## 4. State management

Uch qatlam, aniq chegaralar bilan:

| Qatlam | Vosita | Nima saqlaydi |
|---|---|---|
| **Server holati** | TanStack Query | do'konlar, buyurtmalar, mahallalar, profil |
| **Sessiya** | React Context | accessToken, activeRole, permissions |
| **Forma** | React Hook Form + Zod | onboarding qadamlari, buyurtma formasi |

**Global store (Zustand/Redux) ISHLATILMAYDI.** Sabab: bu ilovadagi
holatning ~90% i server holati, va uni Query allaqachon boshqaradi
(cache, invalidatsiya, retry). Uni Zustand'ga ko'chirish ikki manba
yaratadi va sinxronlash muammosini keltirib chiqaradi.

### Query kalitlari va yangilanish siyosati

| Kalit | `staleTime` | `refetchInterval` | Izoh |
|---|---|---|---|
| `['neighborhoods']` | 1 soat | — | deyarli o'zgarmaydi |
| `['profile']` | 5 daq | — | |
| `['stores', neighborhoodId]` | 2 daq | — | do'kon ochiq/yopiq bo'lishi mumkin |
| `['orders', 'active']` | 0 | **5 s** | faol buyurtma — tez yangilanishi kerak |
| `['orders', orderId]` | 0 | **5 s** (faqat faol statusda) | |
| `['orders', 'history']` | 1 daq | — | |

> **Polling vaqtinchalik.** WebSocket ulangach (`socket.ts`),
> `refetchInterval` o'chiriladi va status push orqali keladi. Polling
> MVP uchun — u sodda va ishonchli, WebSocket esa qo'shimcha infratuzilma.
> Ikkalasi birga ishlashi mumkin: WS ulanmasa polling zaxira bo'lib qoladi.

---

## 5. API integratsiyasi

| Ekran | Endpoint | Holat |
|---|---|---|
| Onboarding 3-qadam | `GET /neighborhoods` | ✗ yozilmagan |
| Onboarding submit | `PATCH /users/me` | ✗ yozilmagan |
| Bosh sahifa | `GET /stores` | ✗ yozilmagan |
| Do'kon sahifasi | `GET /stores/:id` | ✗ yozilmagan |
| Buyurtma yaratish | `POST /orders` | ✗ yozilmagan |
| Buyurtma holati | `GET /orders/:id` | ✗ yozilmagan |
| Tarix | `GET /orders?status=...` | ✗ yozilmagan |
| Bekor qilish | `POST /orders/:id/cancel` | ✗ yozilmagan |
| Profil | `GET /users/me` | ✗ yozilmagan |

**Barchasi yozilishi kerak.** Hozir faqat `/auth/*` va `/invite-codes/*` bor.

### `POST /orders` — so'rov va javob

```jsonc
// So'rov
{
  "storeId": "uuid",
  "deliveryAddress": "Navoiy ko'chasi 12, 3-xonadon",
  "customerNote": "2 kg olma, 1 non, 1 l sut"
}

// Javob 201
{
  "data": {
    "id": "uuid",
    "orderCode": "483920",              // 6 xonali
    "status": "PENDING_STORE_CONFIRMATION",
    "storeId": "uuid",
    "storeName": "Test Do'kon",
    "storePhone": "+998901234567",       // qo'ng'iroq uchun
    "neighborhoodId": "uuid",
    "subtotalAmount": "0",               // do'konchi keyin belgilaydi
    "deliveryFee": "0",
    "totalAmount": "0",
    "deliveryAddress": "...",
    "customerNote": "...",
    "createdAt": "2026-07-19T14:00:00Z",
    "expiresAt": "2026-07-19T14:10:00Z"  // ← timer shu bilan hisoblanadi
  }
}
```

**`expiresAt` server tomonidan hisoblanadi** va javobga qo'shiladi.
Client uni `now()` bilan solishtirib timer ko'rsatadi. Client o'z
soatiga tayanmasligi uchun — javobda `serverTime` ham qaytarilishi
mumkin, lekin MVP'da qurilma soati yetarli deb hisoblaymiz (bir necha
soniyalik farq muhim emas).

---

## 6. Ekranlar va holatlar

### 6.1 Bosh sahifa — do'konlar

```
┌────────────────────────────────┐
│  📍 Test Mahalla               │   ← mahalla nomi (o'zgartirib bo'lmaydi)
│                                │
│  ┌──────────────────────────┐  │
│  │ 🏪 Test Do'kon           │  │
│  │    Oziq-ovqat            │  │
│  │    ● Ochiq               │  │
│  └──────────────────────────┘  │
│  ┌──────────────────────────┐  │
│  │ 🏪 Baraka Market         │  │
│  │    Oziq-ovqat            │  │
│  │    ○ Yopiq               │  │   ← bosilmaydi, xira
│  └──────────────────────────┘  │
└────────────────────────────────┘
```

| Holat | Ko'rinish |
|---|---|
| **Loading** | 3 ta skeleton karta (spinner emas — layout siljimasin) |
| **Empty** | 🏪 "Mahallangizda hali do'kon yo'q" + "Tez orada qo'shiladi" |
| **Error** | ⚠️ "Do'konlarni yuklab bo'lmadi" + [Qayta urinish] |
| **Offline** | 📡 "Internet aloqasi yo'q" + oxirgi cache'langan ro'yxat |

### 6.2 Buyurtma yaratish

```
┌────────────────────────────────┐
│  ← Test Do'kon                 │
│                                │
│  Yetkazib berish manzili *     │
│  ┌──────────────────────────┐  │
│  │ Navoiy ko'chasi 12       │  │
│  └──────────────────────────┘  │
│                                │
│  Nima kerak? *                 │
│  ┌──────────────────────────┐  │
│  │ 2 kg olma                │  │
│  │ 1 non                    │  │
│  │ 1 l sut                  │  │
│  └──────────────────────────┘  │
│  Iloji boricha aniq yozing —   │
│  do'konchi shu bo'yicha        │
│  tayyorlaydi.        142/1000  │
│                                │
│  ℹ️ Narxni do'konchi buyurtmani │
│     qabul qilgandan keyin       │
│     belgilaydi.                 │
│                                │
│      [Buyurtma berish]         │   ← Telegram MainButton
└────────────────────────────────┘
```

**Narx haqidagi izoh majburiy** — mijoz narxni ko'rmasdan buyurtma
berayotganini tushunishi kerak, aks holda bu ishonchsizlik tug'diradi.

### 6.3 Buyurtma holati — asosiy ekran

```
┌────────────────────────────────┐
│         Buyurtma raqami        │
│         ┌────────────┐         │
│         │  483920    │         │   ← katta, tanlanadigan (nusxa olish)
│         └────────────┘         │
│                                │
│      ⏱  09:42                  │   ← orqaga sanash
│   Do'kon javobini kutmoqda     │
│                                │
│  ●━━━━○━━━━○━━━━○              │
│  Kutilmoqda                    │
│  Qabul qilindi                 │
│  Yo'lda                        │
│  Yetkazildi                    │
│                                │
│  ┌──────────────────────────┐  │
│  │ 🏪 Test Do'kon           │  │
│  │ 📞 +998 90 123 45 67     │  │
│  │        [Qo'ng'iroq]      │  │   ← tel: havolasi
│  └──────────────────────────┘  │
│                                │
│  Manzil: Navoiy ko'chasi 12    │
│  Buyurtma: 2 kg olma, 1 non... │
│                                │
│         [Bekor qilish]         │   ← faqat CONFIRMED'gacha
└────────────────────────────────┘
```

**Timer holatlari:**

| Qolgan vaqt | Ko'rinish |
|---|---|
| > 2 daq | ⏱ `09:42` — normal (kulrang) |
| ≤ 2 daq | ⏱ `01:30` — ogohlantirish (sariq) |
| 0 | Timer o'rniga: "Do'kon javob bermadi" |

Timer nolga yetganda client **avtomatik ravishda** `GET /orders/:id`
so'rovini yuboradi — server allaqachon `AUTO_CANCELLED` qilgan bo'lishi
kerak. Ya'ni client timer'ga **qaror qabul qilish uchun** ishonmaydi,
u faqat ko'rsatadi; haqiqat manbai — server statusi.

**Status → UI matn xaritasi:**

| Status | Mijozga ko'rinadigan matn |
|---|---|
| `PENDING_STORE_CONFIRMATION` | Do'kon javobini kutmoqda |
| `CONFIRMED_BY_STORE` | Qabul qilindi, kuryer izlanmoqda |
| `REJECTED_BY_STORE` | Do'kon rad etdi |
| `AWAITING_COURIER` | Kuryer izlanmoqda |
| `COURIER_ASSIGNED` | Kuryer yo'lga chiqdi |
| `PICKED_UP` / `IN_TRANSIT` | Buyurtmangiz yo'lda |
| `COMPLETED` | Yetkazildi |
| `AUTO_CANCELLED` | Do'kon javob bermadi |
| `CANCELLED_BY_CUSTOMER` | Siz bekor qildingiz |

Ichki status nomlari **hech qachon mijozga ko'rsatilmaydi**.

### 6.4 Tarix

| Holat | Ko'rinish |
|---|---|
| **Loading** | 3 skeleton karta |
| **Empty** | 📦 "Hali buyurtma bermagansiz" + [Do'konlarni ko'rish] |
| **Error** | ⚠️ + [Qayta urinish] |

Faol buyurtma bo'lsa — ro'yxat tepasida ajratib ko'rsatiladi.

---

## 7. Forma validatsiyasi

Barcha schema'lar `@qorgon/shared`da — backend bilan **bir xil manba**.

| Maydon | Qoida | Xato matni |
|---|---|---|
| `firstName` | 1–128 belgi | "Ism kiritilishi shart" |
| `lastName` | 0–128, ixtiyoriy | — |
| `phoneNumber` | `+998` + 9 raqam | "Telefon raqami noto'g'ri" |
| `neighborhoodId` | uuid, ro'yxatdan | "Mahallani tanlang" |
| `deliveryAddress` | 5–500 belgi | "Manzilni to'liqroq yozing" |
| `customerNote` | 3–1000 belgi | "Nima kerakligini yozing" |

**Validatsiya vaqti:** `onBlur` (yozayotganda bezovta qilmaslik uchun),
submit'da esa hammasi. Server xatosi kelsa — maydon ostida ko'rsatiladi
(`error.details[].field` orqali).

---

## 8. To'liq UX oqimi

```
Mini App ochildi
      │
      ▼
  POST /auth/telegram
      │
      ├── profil to'liq emas ──► ONBOARDING (1→2→3) ──┐
      │                                                │
      └── profil to'liq ───────────────────────────────┤
                                                       ▼
                                              BOSH SAHIFA (do'konlar)
                                                       │
                                          do'kon tanlandi
                                                       ▼
                                              DO'KON SAHIFASI
                                                       │
                                        [Buyurtma berish]
                                                       ▼
                                              BUYURTMA FORMASI
                                                       │
                                              POST /orders
                                                       ▼
                                        ┌─────────────────────────┐
                                        │   BUYURTMA HOLATI       │
                                        │   kod + timer + status  │
                                        └───────────┬─────────────┘
                                                    │ 5s polling
                        ┌───────────────────────────┼──────────────────┐
                        ▼                           ▼                  ▼
              do'kon qabul qildi          timer tugadi          do'kon rad etdi
                        │                           │                  │
                        ▼                           ▼                  ▼
              kuryer → yo'lda → yetkazildi   AUTO_CANCELLED    REJECTED_BY_STORE
                        │                           │                  │
                        └───────────────────────────┴──────────────────┘
                                                    ▼
                                                 TARIX
```

---

## 9. Backend uchun kelib chiqadigan talablar

Bu hujjatdan quyidagilar kelib chiqadi va ular yozilishi kerak:

1. **`GET /neighborhoods`** — onboarding 3-qadami uchun (`isActive=true`)
2. **`PATCH /users/me`** — ism + telefon + **mahalla** (`UserRole.neighborhoodId` yangilanadi)
3. **`GET /users/me`** — onboarding kerakmi yoki yo'qligini aniqlash uchun
4. **`GET /stores`** — mijozning mahallasidagi `ACTIVE` do'konlar, `phoneNumber` bilan
5. **`POST /orders`** — `expiresAt` hisoblab qaytarish
6. **`GET /orders/:id`**, **`GET /orders`** — status + timer ma'lumoti
7. **`POST /orders/:id/cancel`** — do'kon summani kiritgunga qadar
8. **Fon vazifasi** — muddati o'tgan buyurtmalarni `AUTO_CANCELLED` qilish

`Order` modeliga **`expiresAt DateTime?`** maydoni qo'shilishi kerak —
uni har safar `createdAt + setting` sifatida hisoblash mumkin, lekin
maydon sifatida saqlash fon vazifasiga indeks bo'yicha tez qidirish
imkonini beradi (`WHERE status=... AND expiresAt < now()`).
