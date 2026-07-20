# Qo'rg'on Dostavka — UI/UX dizayn tizimi

## 0. Mahsulot nima haqida

Bu Uber Eats emas. Bu **bitta mahalla** miqyosidagi yetkazib berish xizmati.

Katalog yo'q: mijoz oddiy matn yozadi ("2 kg olma, 1 ta non, 1 litr sut"),
do'konchi narxni **qo'lda belgilaydi**. Ya'ni buyurtma — bu savat emas,
bu **suhbat**.

Va eng muhimi: **taymer**. Do'kon belgilangan vaqtda javob bermasa,
buyurtma avtomatik bekor bo'ladi. Kuryer biriktirilgach, u ham qabul
qilishi yoki rad etishi kerak.

Shundan kelib chiqadigan yagona savol — interfeys har bir ekranda shunga
javob berishi kerak:

> **Hozir kimning navbati, va uning qancha vaqti qoldi?**

Butun dizayn tizimi shu savol atrofida qurilgan.

---

## 1. Dizayn yo'nalishi: "Sopol" (Ceramic)

### Rang

Brief "juda ko'p rangdan foydalanmaslik" deydi. Shuning uchun qoida:

> **Bitta brend rangi + neytral shkala. Semantik ranglar FAQAT
> badge'larda va nuqtalarda — hech qachon fon sifatida emas.**

Brend rangi — Samarqand/Buxoro koshinlarining chuqur ko'k rangi.
Bu mahalliy, lekin qoloq emas; pul bilan ishlaydigan xizmat uchun
"ishonchli" o'qiladi. Va bu SaaS'ning odatiy binafsha/indigo'si emas.

| Token | Qiymat | Ishlatilishi |
|---|---|---|
| `--brand` | `#115E9A` | Asosiy amal, faol holat, faol nav |
| `--brand-weak` | `#EAF2FA` | Faqat tanlangan qator foni |
| `--ink` | `#0F1621` | Asosiy matn |
| `--ink-muted` | `#5B6875` | Ikkilamchi matn, yorliqlar |
| `--surface` | `#FFFFFF` | Kartalar |
| `--surface-sunken` | `#F4F6F8` | Sahifa foni |
| `--border` | `#E3E8EE` | Chegaralar, ajratgichlar |

Semantik (faqat badge/nuqta):

| Token | Qiymat | Ma'nosi |
|---|---|---|
| `--wait` | `#B45309` | Javob kutilmoqda, taymer ketmoqda |
| `--go` | `#115E9A` | Jarayonda (brend rangi bilan bir xil — ataylab) |
| `--done` | `#15803D` | Yakunlandi |
| `--stop` | `#B42318` | Bekor qilindi, xato |

Jami **4 ta semantik + 1 brend + neytral shkala**.

> **Nega binafsha gradientdan voz kechildi.** Gradient + glassmorphism +
> binafsha — 2021-yilgi "premium" uslub. U "clean" va "professional"
> talabiga zid, va `backdrop-filter` arzon Android telefonlarda
> (mahalla auditoriyasining asosiy qismi) scroll'ni sezilarli sekinlatadi.

### Telegram mavzusiga moslashish

Ilova Telegram ichida yashaydi. Foydalanuvchi Telegram'ni tungi rejimda
ishlatsa, oq ilova ochilishi — qo'pol.

Shuning uchun tokenlar **Telegram `themeParams` dan olinadi**, o'z
qiymatlarimiz esa zaxira (fallback) bo'ladi:

```
tg.themeParams.bg_color        → --surface
tg.themeParams.secondary_bg_color → --surface-sunken
tg.themeParams.text_color      → --ink
tg.themeParams.hint_color      → --ink-muted
tg.themeParams.link_color      → --brand
```

Telegram tashqarisida (brauzerda test) — bizning qiymatlarimiz ishlaydi.
`tg.onEvent('themeChanged')` orqali jonli almashadi.

### Tipografika

| Rol | Shrift | Nega |
|---|---|---|
| Display | **Manrope** (variable, 600/800) | Geometrik, xarakterli, `o'` va `g'` belgilarini to'g'ri chizadi |
| Body | System stack | Tarmoqdan 0 bayt. Mahalla internetida har bir KB muhim |
| Raqamlar | Manrope + `tabular-nums` | Pastga qarang |

**Raqamlar alohida muomala oladi.** Bu bezak emas, funksiya:

- Taymer `02:41 → 02:40` ga o'tganda raqamlar **sakramasligi** kerak
- Pul summalari ro'yxatda **ustma-ust tekislanishi** kerak
- Buyurtma kodi `#483920` — bu identifikator, matn emas

Shuning uchun butun ilovada `font-variant-numeric: tabular-nums`, va
kod/summa/taymer uchun alohida `.numeric` sinfi.

### Tipo shkalasi

```
display-lg   28px / 700 / -0.02em   Balans summasi, bosh sarlavha
display-md   22px / 700 / -0.02em   Sahifa sarlavhasi
title        17px / 600             Karta sarlavhasi
body         15px / 400             Asosiy matn
label        13px / 500             Yorliqlar
caption      12px / 500 / 0.02em    Badge, meta
```

### Bo'shliq va shakl

4px grid: `4 / 8 / 12 / 16 / 24 / 32`.
Radius: `8px` (input, badge), `12px` (karta), `16px` (modal).
Soya: deyarli yo'q — chegara (`--border`) bilan ajratamiz. Bu "clean"
o'qiladi va arzon qurilmada tezroq render bo'ladi.

---

## 2. Signature element: "Estafeta" chizig'i

Bu ilova eslab qolinadigan yagona element.

Buyurtma — bu **estafeta tayoqchasi**: mijoz → do'kon → kuryer → yetkazildi.
Har bir karta ustida shu uzatishni ko'rsatadigan 4 bo'limli chiziq turadi:

```
   Mijoz      Do'kon     Kuryer     Yetdi
   ●━━━━━━━━━━━●━━━━━━━━━━━◐··········○
                            └ 02:41
```

Qoidalar:

- To'ldirilgan bo'lim — bosqich o'tilgan
- **Yarim to'ldirilgan (◐) — hozir kimning navbati**
- Taymer ketayotgan bo'lsa, u aynan **faol bo'lim ostida** ko'rinadi —
  alohida vidjet emas
- Bekor qilinganda chiziq to'xtagan joyida `--stop` rangga aylanadi

Nega bu muhim: hozirgi interfeysda status matn (`WAITING_FOR_STORE`) va
taymer alohida joylarda. Foydalanuvchi ikkalasini o'qib, boshida
birlashtirishi kerak. Estafeta chizig'i buni bitta qarashga aylantiradi.

**Boshqa hamma narsa jim turadi.** Butun jasorat shu yerga sarflanadi.

---

## 3. Telegram-native xatti-harakat

Bular mini-app'ni "mobil sayt"dan ajratadigan narsalar:

| Telegram API | Qayerda | Nega |
|---|---|---|
| `MainButton` | Har bir ekranning asosiy amali | Telegram'ning o'z tugmasi. Klaviatura ochilganda to'g'ri joylashadi, native his beradi |
| `BackButton` | Buyurtma tafsiloti, Tarix, Admin ichki sahifalari | Foydalanuvchi Telegram'ning odatiy navigatsiyasini kutadi |
| `HapticFeedback` | Buyurtma qabul/rad, status o'zgarishi, xato | Kuryer telefonni cho'ntakdan olmasdan ham sezadi |
| `themeParams` | Butun rang tizimi | Yuqoriga qarang |
| `expand()` | Ishga tushishda | To'liq balandlik |
| `viewportStableHeight` | Layout balandligi | Klaviatura ochilganda layout buzilmasin |
| `showConfirm()` | Destruktiv amallar | Native dialog, bizning modal emas |

> `MainButton` ishlatilgani uchun ekranlarda **o'z "pastki qotirilgan
> tugma"imiz yo'q**. Bu 60px vertikal joyni bo'shatadi.

---

## 4. Umumiy komponentlar (primitives)

Bir marta yoziladi, hamma joyda ishlatiladi.

| Komponent | Variantlar |
|---|---|
| `Button` | `primary` / `secondary` / `ghost` / `danger`; `sm` / `md`; `loading`, `disabled`, `fullWidth` |
| `Card` | `default` / `interactive` (bosiladigan) |
| `StatusBadge` | 8 ta `OrderStatus` dan avtomatik rang + matn |
| `RelayStrip` | Signature element. `status` + `expiresAt` qabul qiladi |
| `Countdown` | `expiresAt` dan sanaydi, `tabular-nums`, 60s qolganda `--stop` |
| `Money` | Decimal string → `50 000 UZS`, tabular |
| `OrderCode` | `#483920`, monospace-ish |
| `Field` | Label + input + xato matni + yordam matni |
| `Sheet` | Pastdan chiquvchi modal (mobil uchun markaziy modaldan qulayroq) |
| `ConfirmDialog` | Telegram `showConfirm()` ga o'raladi |
| `Skeleton` | Shaklga mos (quyida) |
| `EmptyState` | Ikonka + sarlavha + tavsif + bitta amal |
| `ErrorState` | Nima bo'ldi + qanday tuzatish + "Qayta urinish" |
| `Toast` | Real-time bildirishnomalar (mavjud `LiveNotification` o'rniga) |
| `SegmentedControl` | Tab'lar (Admin panel, Tarix filtri) |
| `DataList` | Admin uchun: mobil'da karta, kengroq ekranda jadval |

### Holat qoidalari (barcha ekranlar uchun bir xil)

**Loading — skeleton, spinner emas.**
Skeleton **yuklanadigan kontentning aynan shaklida** bo'lishi kerak.
Umumiy kulrang to'rtburchak — bu "yuklanmoqda" degani; shaklga mos
skeleton esa "mana shu yerda 3 ta buyurtma kartasi bo'ladi" deydi va
kontent kelganda sahifa **sakramaydi**.

**Empty — taklif, xabar emas.**
Har bir bo'sh ekranda: nima yo'qligi + **nima qilish kerakligi** +
bitta tugma. "Ma'lumot yo'q" — taqiqlangan.

**Error — nima bo'ldi va qanday tuzatish.**
Kechirim so'ramaydi, noaniq bo'lmaydi. Har doim qayta urinish yo'li bor.
Tarmoq xatosi va server xatosi farqlanadi.

---

## 5. Mini App ekranlari

### 5.1 Customer Dashboard

**Layout**

```
┌─────────────────────────────┐
│ Salom, Anvar        [avatar]│  ← header, rol almashtirgich
├─────────────────────────────┤
│ ╭─────────────────────────╮ │
│ │ FAOL BUYURTMA           │ │  ← eng muhim blok, tepada
│ │ #483920      [Kutilmoqda]│ │
│ │ ●━━━●━━━◐····○          │ │  ← estafeta + taymer
│ │       02:41             │ │
│ │ Qo'rg'on Minimarket     │ │
│ │ 2 kg olma, non, sut     │ │
│ │ ─────────────────────── │ │
│ │ [Bekor qilish]          │ │
│ ╰─────────────────────────╯ │
│                             │
│ MAHALLADAGI DO'KONLAR       │
│ ╭──────╮ ╭──────╮ ╭──────╮ │
│ │Do'kon│ │Do'kon│ │Do'kon│ │  ← ochiq/yopiq nuqta bilan
│ ╰──────╯ ╰──────╯ ╰──────╯ │
└─────────────────────────────┘
   [MainButton: Buyurtma berish]
```

**Komponentlar:** `RelayStrip`, `StatusBadge`, `Countdown`, `Card(interactive)`, `EmptyState`

**Amallar:** buyurtma yaratish (MainButton) · faol buyurtmani bekor qilish (confirm) · do'kon tanlash · tarixga o'tish

**Loading:** 1 ta faol-buyurtma skeleton + 3 ta do'kon kartasi skeleton

**Empty:** faol buyurtma yo'q → "Hozircha buyurtmangiz yo'q. Mahallangizdagi do'kondan buyurtma bering." + MainButton faol
Do'kon yo'q → "Mahallangizda hali ochiq do'kon yo'q. Do'konlar ish boshlaganda shu yerda ko'rinadi."

**Error:** yuklanmadi → to'liq ekran `ErrorState` + Qayta urinish. Buyurtma yaratishda xato → maydon ostida inline xato (balans/do'kon yopiq/faol buyurtma bor — har biri o'z matni bilan)

---

### 5.1a Buyurtma berish (Create Order)

Katalog yo'q — buyurtma bu **suhbat**. Shuning uchun bu ekranda savat,
miqdor tanlagichi va narx yo'q; faqat do'kon tanlash va ikkita matn.

**Layout:** do'kon ro'yxati (tanlangani belgilanadi) · "Nima kerak"
matn maydoni · "Yetkazish manzili" · pastda narx qanday belgilanishi
haqida izoh

**Komponentlar:** `Card(interactive)`, `Field(multiline)`, `Section`

**Amallar:** do'kon tanlash · matn kiritish · yuborish (MainButton)

**Loading:** MainButton `loading`, maydonlar bloklanadi

**Empty:** ochiq do'kon yo'q → "Do'konlar ish boshlaganda buyurtma
berish mumkin bo'ladi" + Orqaga

**Error:** server xatosi tepada, butun amalga tegishli bo'lgani uchun
(do'kon balansi / faol buyurtma cheklovi / do'kon yopilgani). **Xatoda
ekran yopilmaydi** — mijoz uzun buyurtma matnini qaytadan yozmasligi
kerak. Maydon validatsiyasi `createOrderSchema` chegaralari bilan bir xil.

> Manzil `localStorage` da eslab qolinadi: mijoz deyarli har doim bitta
> manzilga — uyiga buyurtma beradi.

### 5.2 Store Owner Dashboard

Bu ekranning yagona vazifasi: **javob kutayotgan buyurtmani darhol
ko'rsatish.** Taymer ketmoqda.

**Layout**

```
┌─────────────────────────────┐
│ Qo'rg'on Minimarket  [Ochiq]│
│ Balans: 45 000 UZS      →   │  ← past bo'lsa --stop rangda ogohlantirish
├─────────────────────────────┤
│ ⚠ JAVOB KUTILMOQDA (2)      │  ← eng tepada, ajratilgan
│ ╭─────────────────────────╮ │
│ │ #483920         02:41   │ │  ← taymer katta, tabular
│ │ Anvar K. · Navoiy 12    │ │
│ │ "2 kg olma, non, sut"   │ │
│ │ [Qabul qilish] [Rad et] │ │
│ ╰─────────────────────────╯ │
│                             │
│ JARAYONDA (3)               │
│ ╭─────────────────────────╮ │
│ │ #483918  ●━━●━━◐··○     │ │
│ │ Kuryer: Shohruz         │ │
│ ╰─────────────────────────╯ │
└─────────────────────────────┘
   [MainButton: Smenani boshlash/yakunlash]
```

**Komponentlar:** `Countdown` (kattalashtirilgan), `RelayStrip`, `Money`, `Sheet` (narx kiritish), `ConfirmDialog`

**Amallar:** smenani ochish/yopish (confirm) · buyurtmani qabul qilish → narx kiritish sheet'i · rad etish (sabab bilan, confirm) · kuryer biriktirish · balans tarixiga o'tish

**Loading:** 2 ta kutilayotgan skeleton + 2 ta jarayondagi skeleton

**Empty:** kutilayotgan yo'q → "Yangi buyurtma yo'q. Kelganda darhol shu yerda ko'rinadi." Smena yopiq bo'lsa → "Smena yopiq. Buyurtma qabul qilish uchun ishni boshlang." + MainButton

**Error:** balans yetarli emas → doimiy banner: "Balans {summa}. Yangi buyurtma qabul qilish uchun kamida {chegara} kerak." + "Balansni to'ldirish" · narx kiritishda validatsiya xatosi inline

---

### 5.3 Courier Dashboard

**Layout**

```
┌─────────────────────────────┐
│ Shohruz I.      [● Onlayn]  │  ← toggle
│ Bugun: 4 ta · 20 000 UZS    │
├─────────────────────────────┤
│ SIZGA TAKLIF (1)            │
│ ╭─────────────────────────╮ │
│ │ #483921                 │ │
│ │ Qo'rg'on Minimarket     │ │  ← mijoz ma'lumoti YO'Q (qabul qilinmagan)
│ │ → Amir Temur ko'chasi   │ │
│ │ Yetkazish: 5 000 UZS    │ │
│ │ [Qabul qilish] [Rad et] │ │
│ ╰─────────────────────────╯ │
│                             │
│ FAOL YETKAZISH              │
│ ╭─────────────────────────╮ │
│ │ #483919  ●━━●━━●━━◐     │ │
│ │ Karima opa  [qo'ng'iroq]│ │  ← endi kontakt ochiq
│ │ Amir Temur 12           │ │
│ │ [Oldim] [Yo'ldaman]     │ │
│ ╰─────────────────────────╯ │
└─────────────────────────────┘
```

> **Xavfsizlik dizaynda ham ko'rinadi.** Kuryer buyurtmani qabul
> qilmaguncha mijozning ismi, telefoni va aniq manzili **ko'rsatilmaydi**
> — faqat ko'cha nomi. Bu backend'dagi qoidaning vizual aksi
> (`realtime-events.md` §2).

**Komponentlar:** `RelayStrip`, `Money`, `StatusBadge`, telefon/xarita tugmalari, `ConfirmDialog`

**Amallar:** onlayn/oflayn · taklifni qabul/rad · "Oldim" → "Yo'ldaman" → "Yetkazdim" · yetkazolmadim (sabab, confirm) · qo'ng'iroq (`tel:`)

**Loading:** 1 taklif + 1 faol skeleton

**Empty:** oflayn → "Siz oflaynsiz. Buyurtma olish uchun onlayn bo'ling." + MainButton. Onlayn, lekin taklif yo'q → "Onlaynsiz. Yangi taklif kelganda telefon tebranadi."

**Error:** taklif allaqachon boshqa kuryerga berilgan (409) → kartani olib tashlash + toast: "Bu buyurtma allaqachon boshqa kuryerga berildi."

---

### 5.4 Order Details

**Layout:** BackButton · Estafeta (to'liq, vaqt belgilari bilan) · Buyurtma tarkibi · Narx tafsiloti · Ishtirokchilar (rolga qarab kesilgan) · Status tarixi (vaqt chizig'i) · Amallar

**Komponentlar:** `RelayStrip(expanded)`, `Money`, `OrderCode`, vaqt chizig'i, `ConfirmDialog`

**Amallar:** roldan kelib chiqadi (mijoz — bekor qilish; do'kon — qabul/rad/kuryer; kuryer — bosqichlar)

**Loading:** to'liq sahifa skeleton (estafeta + 3 blok)

**Empty:** yo'q (buyurtma har doim bor)

**Error:** 404 → "Buyurtma topilmadi. U bekor qilingan yoki sizga tegishli emas." + Orqaga

---

### 5.5 Order History

**Layout:** `SegmentedControl` (Hammasi / Yakunlangan / Bekor qilingan) · sana bo'yicha guruhlangan ro'yxat · infinite scroll (cursor)

**Komponentlar:** `SegmentedControl`, ixcham buyurtma qatori, `StatusBadge`, `Money`, sana ajratgichi

**Amallar:** filtr · buyurtmaga o'tish · pastga scroll → keyingi sahifa

**Loading:** boshlang'ich — 6 ta qator skeleton; qo'shimcha yuklash — pastda 2 ta

**Empty:** "Hali buyurtma tarixi yo'q." · filtrda → "Bu filtrga mos buyurtma yo'q." + "Filtrni tozalash"

**Error:** ro'yxat oxirida inline xato + "Qayta urinish" (bor kontent yo'qolmaydi)

---

### 5.6 Balance

**Layout**

```
┌─────────────────────────────┐
│ BALANS                      │
│ 45 000 UZS                  │  ← display-lg, tabular
│ Minimal: 10 000 UZS         │
│ ▓▓▓▓▓▓▓▓░░  yetarli         │  ← chegaraga nisbatan
├─────────────────────────────┤
│ TRANZAKSIYALAR              │
│ ─ Komissiya      −2 000     │
│   #483920 · 19-iyul         │
│ ─ To'ldirish   +50 000      │
└─────────────────────────────┘
```

**Komponentlar:** `Money`, chegara indikatori, tranzaksiya qatori (yo'nalish bo'yicha `--done`/`--stop`), `SegmentedControl`

**Amallar:** tranzaksiyalarni filtrlash · bog'liq buyurtmaga o'tish

**Loading:** summa skeleton + 5 qator

**Empty:** "Hali tranzaksiya yo'q."

**Error:** to'liq `ErrorState` + qayta urinish. Chegaradan past bo'lsa — bu xato emas, **ogohlantirish holati**: banner + tushuntirish

---

### 5.7 Profile

**Layout:** avatar + ism + telefon · rollar ro'yxati (har biri holati bilan) · mahalla · sozlamalar · chiqish

**Komponentlar:** ro'yxat qatorlari, `StatusBadge` (rol holati), `ConfirmDialog` (chiqish)

**Amallar:** rol almashtirish · invite kod kiritishga o'tish · chiqish (confirm)

**Loading:** profil boshi + 4 qator skeleton

**Empty:** faol rol yo'q → "Sizda hali faol rol yo'q. Do'kon yoki kuryer bo'lish uchun taklif kodini kiriting." + MainButton

**Error:** `ErrorState` + qayta urinish

---

### 5.8 Role Switcher

Alohida sahifa emas — **pastdan chiquvchi `Sheet`**. Rol almashtirish tez
va tez-tez bo'ladigan amal; to'liq sahifa navigatsiyasi ortiqcha.

**Layout:** har bir rol qatori: ikonka · nomi · konteksti (do'kon/mahalla nomi) · faoli belgilangan

**Amallar:** rolni tanlash → sheet yopiladi, ilova qayta yuklanadi · haptic

**Loading:** sheet ochilishida rollar allaqachon sessiyada — yuklanish yo'q

**Empty:** bitta rol bo'lsa switcher umuman ko'rsatilmaydi

**Error:** almashtirish muvaffaqiyatsiz → sheet ichida inline xato, sheet yopilmaydi

---

### 5.9 Invite Code Activation

**Layout:** tushuntirish · katta kod maydoni (6 belgi, `--numeric`, avtomatik katta harf) · tasdiqlash

**Komponentlar:** `Field` (kod formatlash bilan), `EmptyState` uslubidagi tushuntirish

**Amallar:** kod kiritish · faollashtirish (MainButton) · muvaffaqiyatda → yangi rol bilan Profile'ga

**Loading:** MainButton `loading` holatida, maydon bloklanadi

**Empty:** yo'q (bu forma)

**Error:** maydon ostida aniq matn — noto'g'ri kod / muddati o'tgan / allaqachon ishlatilgan / o'z kodingiz. Har biri alohida xabar, umumiy "Xato" emas

---

## 6. Admin panel ekranlari

Admin panel **ma'lumot zichligi** bo'yicha mini-app'dan farq qiladi:
kichikroq shrift, zichroq qatorlar, ko'proq ustun. Lekin **bir xil
tokenlar** — bu bitta mahsulot.

`DataList` naqshi: tor ekranda karta, keng ekranda jadval.

### 6.1 Dashboard
**Layout:** 4 ta KPI (bugungi buyurtma / yakunlangan / bekor / aylanma) · so'nggi buyurtmalar · e'tibor talab qiladiganlar (past balansli do'konlar)
**Amallar:** sana oralig'i · bo'limga o'tish
**Loading:** 4 KPI skeleton + 5 qator
**Empty:** "Bu oraliqda ma'lumot yo'q." + "Oraliqni kengaytirish"
**Error:** har bir blok alohida — biri yiqilsa qolgani ko'rinadi

### 6.2 Statistics
**Layout:** filtrlar (sana, mahalla, do'kon, kuryer) · vaqt bo'yicha grafik · taqsimot jadvallari
**Amallar:** filtrlash · CSV eksport
**Loading:** grafik skeleton (balandligi saqlanadi)
**Empty:** "Tanlangan filtrlarga mos ma'lumot yo'q." + "Filtrlarni tozalash"
**Error:** `ErrorState` + qayta urinish

### 6.3 Neighborhoods
**Layout:** mahallalar ro'yxati (nomi, do'kon soni, kuryer soni, radius) · qo'shish
**Amallar:** yaratish/tahrirlash (`Sheet`) · super-admin biriktirish
**Loading:** 5 qator
**Empty:** "Hali mahalla qo'shilmagan." + "Mahalla qo'shish"
**Error:** forma ichida maydonga bog'langan xatolar

### 6.4 Stores
**Layout:** qidiruv + holat filtri · do'kon qatori (nomi, mahalla, holat nuqtasi, balans)
**Amallar:** yaratish/tahrirlash · faollashtirish/bloklash (confirm) · balans tuzatish · egasiga taklif kodi
**Loading:** 6 qator
**Empty:** "Do'kon topilmadi." / filtrda → "Filtrni tozalash"
**Error:** qatorda amal xatosi → shu qatorda inline, ro'yxat qayta yuklanmaydi

### 6.5 Couriers
Stores bilan bir xil naqsh + onlayn/oflayn holati va joriy yuklama

### 6.6 Orders
**Layout:** filtrlar (holat, mahalla, sana) · buyurtma qatorlari · tafsilotga o'tish
**Amallar:** ko'rish · majburiy bekor qilish (sabab **majburiy**, confirm)
**Loading:** 8 qator
**Empty:** "Bu filtrlarga mos buyurtma yo'q."
**Error:** `ErrorState`

### 6.7 Balances
**Layout:** egasi bo'yicha ro'yxat (do'kon/kuryer, joriy summa, chegara holati) · past balanslar tepada
**Amallar:** to'ldirish · tuzatish (CREDIT/DEBIT, sabab majburiy, confirm — **bu pul amali**)
**Loading:** 6 qator
**Empty:** "Balans yozuvi yo'q."
**Error:** tuzatish muvaffaqiyatsiz → sheet ochiq qoladi, summa saqlanadi

### 6.8 Settings
**Layout:** guruhlangan sozlamalar (taymer, komissiya, limitlar, balans chegarasi) · har birida joriy qiymat va tushuntirish
**Amallar:** tahrirlash (confirm — **global ta'sir**)
**Loading:** 3 guruh skeleton
**Empty:** yo'q
**Error:** maydon ostida inline, eski qiymat saqlanadi

### 6.9 Users
**Layout:** qidiruv · foydalanuvchi qatori (ism, telefon, rollar, holat)
**Amallar:** rol berish/olib tashlash · bloklash/blokdan chiqarish (confirm) · sessiyalarni bekor qilish
**Loading:** 8 qator
**Empty:** "Foydalanuvchi topilmadi."
**Error:** qatorda inline

---

## 7. Confirmation dialog qoidasi

Tasdiqlash **faqat** quyidagilarda. Ortiqcha dialog foydalanuvchini
o'qimasdan bosishga o'rgatadi va himoya kuchini yo'qotadi.

| Amal | Nega |
|---|---|
| Buyurtmani rad etish / bekor qilish | Qaytarib bo'lmaydi |
| Smenani yakunlash | Yangi buyurtma to'xtaydi |
| Yetkazib bo'lmadi | Buyurtmani yopadi, komissiyaga ta'sir qiladi |
| Balans tuzatish | Pul amali |
| Foydalanuvchini bloklash | Kirishni to'sadi |
| Sozlamani o'zgartirish | Global ta'sir |
| Chiqish | Sessiya tugaydi |

**Tasdiqlash SHART EMAS:** buyurtmani qabul qilish, kuryer biriktirish,
"Oldim"/"Yo'ldaman", rol almashtirish, filtr. Bular qaytariladigan yoki
oldinga yo'naltirilgan amallar.

Dialog matni **amalni nomlaydi**: tugma "Rad etish" bo'lsa, dialog ham
"Rad etilsinmi?" deydi va tasdiq tugmasi "Rad etish" bo'ladi — "OK" emas.

---

## 8. Amalga oshirish qarori

**Tailwind qo'shilmaydi.** Sabablar:

- Loyihada hozir CSS o'zgaruvchilari bor va ular Telegram `themeParams`
  bilan ishlashi kerak — bu CSS custom properties'ning tabiiy ishi
- Yangi build bog'liqligi = mini-app bundle va build vaqti
- 18 ekran uchun kerak bo'lgan narsa — ~20 ta primitive komponent,
  utility sinflar okeani emas

O'rniga: **token qatlami (CSS custom properties) + tipizatsiyalangan
primitive komponentlar**. Inline style'lar primitive'lar ichiga
ko'chiriladi.

Fayl tuzilishi:

```
src/
  design/
    tokens.css        ← ranglar, tipo, bo'shliq, radius
    telegram-theme.ts ← themeParams → tokens ko'prigi
  components/
    primitives/       ← Button, Card, Badge, Field, Sheet, ...
    states/           ← Skeleton, EmptyState, ErrorState
    order/            ← RelayStrip, Countdown, OrderCode, Money
  pages/
    customer/ store/ courier/ shared/ admin/
```

---

## 9. Sifat darajasi (quality floor)

Bular e'lon qilinmaydi, shunchaki bajariladi:

- Barcha interaktiv element ≥ 44×44px teginish maydoni
- Klaviatura fokusi ko'rinadi (`:focus-visible`)
- `prefers-reduced-motion` hurmat qilinadi
- Matn kontrasti ≥ 4.5:1 (badge'lar ham)
- Skeleton'lar layout sakrashini oldini oladi
- Har bir xato holatida qayta urinish yo'li bor
- Ilova 320px kenglikda ham buzilmaydi
