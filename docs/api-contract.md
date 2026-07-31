# Qo'rg'on Dostavka — API Contract v1

Bu hujjat backend, Mini App va Admin Panel o'rtasidagi **yagona shartnoma**.
Kod yozishdan oldin shu yerda kelishiladi; kod bu hujjatga ergashadi, aksincha emas.

---

## 1. Global konvensiyalar

### 1.1 Base URL va versiyalash

```
https://api.qorgon.uz/api/v1
```

Versiya URL'da (`/v1`). Buzuvchi o'zgarish `/v2` ochadi — eski Mini App
versiyalari Telegram cache'ida uzoq qolishi mumkin, shuning uchun eski
versiyani birdan o'chirib bo'lmaydi.

### 1.2 Autentifikatsiya header'lari

| Header | Majburiy | Izoh |
|---|---|---|
| `Authorization: Bearer <accessToken>` | Ha (public endpoint'lardan tashqari) | JWT access token |
| `X-Active-Role: <ROLE_NAME>` | Yo'q | So'rov darajasidagi rol tanlovi. **Taklif**, huquq emas — server uni user'ning haqiqiy rollari bilan solishtiradi, mos kelmasa `403 ROLE_NOT_ASSIGNED` |
| `Idempotency-Key: <uuid>` | Moliyaviy `POST`larda ha | Balans to'ldirish/tuzatish uchun majburiy |

### 1.3 Javob konverti

Muvaffaqiyat (bitta obyekt):
```jsonc
{ "data": { "id": "...", "..." : "..." } }
```

Muvaffaqiyat (ro'yxat):
```jsonc
{
  "data": [ /* ... */ ],
  "meta": { "page": 1, "limit": 20, "total": 137, "totalPages": 7 }
}
```

Xato:
```jsonc
{
  "error": {
    "code": "INSUFFICIENT_BALANCE",
    "message": "Balansingiz yetarli emas",
    "details": [ { "field": "amount", "message": "..." } ]  // ixtiyoriy
  }
}
```

`204 No Content` javoblarida tana bo'lmaydi.

### 1.4 Pagination

Barcha ro'yxat endpoint'lari **offset-based**:

| Param | Default | Chegara |
|---|---|---|
| `page` | 1 | ≥ 1 |
| `limit` | 20 | 1–100 |

`limit > 100` → `400 VALIDATION_ERROR`. Chegarasiz `limit` — DoS vektori
(bitta so'rov bilan butun jadvalni tortib olish).

> **Istisno:** `GET /orders` real-time ro'yxat bo'lgani uchun cursor
> pagination'ga o'tishi mumkin (`?cursor=<orderId>&limit=20`). MVP'da
> offset bilan boshlanadi, yuklama o'sganda ko'chiriladi.

### 1.5 Sorting

```
?sort=createdAt:desc
?sort=status:asc,createdAt:desc
```

Har bir endpoint **oq ro'yxat** (whitelist) bilan cheklanadi — ixtiyoriy
maydon bo'yicha saralashga ruxsat berilmaydi (indekssiz maydon bo'yicha
saralash — sekin so'rov va DoS vektori). Ro'yxatdan tashqari maydon →
`400 VALIDATION_ERROR`.

### 1.6 Filtering

Generik filtr DSL (`?filter[status][in]=...`) **ishlatilmaydi** — u
Prisma'ga to'g'ridan-to'g'ri o'tsa, hujumchi ixtiyoriy `where` qurishi
mumkin. Har bir filtr — aniq, oldindan e'lon qilingan query param:

```
?status=CONFIRMED_BY_STORE&neighborhoodId=<uuid>&from=2026-07-01&to=2026-07-19&search=olma
```

`search` — maxsus: faqat oldindan belgilangan maydonlar bo'yicha
`contains` (masalan `Store.name`), `mode: 'insensitive'`.

### 1.7 Qamrov (scope) qoidasi — barcha ro'yxatlarda

| Rol | Ko'radigan ma'lumot |
|---|---|
| `CUSTOMER` | Faqat o'ziniki + o'z mahallasidagi `ACTIVE` do'konlar |
| `STORE_OWNER` | Faqat o'z do'koni bilan bog'liq |
| `COURIER` | Faqat o'ziga tayinlangan |
| `SUPER_ADMIN` | Faqat o'z `neighborhoodId` doirasidagi hamma narsa |
| `ADMIN` | Global |

Bu **server tomonida majburiy** — client `neighborhoodId` yuborsa ham,
`SUPER_ADMIN` uchun u o'z mahallasi bilan almashtiriladi (`buildNeighborhoodFilter`).

### 1.8 Rate limiting

**Kalitlash strategiyasi:** autentifikatsiyalangan so'rovlar **sessiya**
bo'yicha (Bearer token hash'i), autentifikatsiyasizlari IP bo'yicha.

> Nega faqat IP emas: O'zbekistonda mobil operatorlar CGNAT ishlatadi —
> minglab abonent bitta tashqi IP orqali chiqadi. IP bo'yicha qattiq limit
> qonuniy foydalanuvchilarni bir-biriga qarshi bloklab qo'yardi.
> Bu kamchilik e2e testda aniqlangan.

| Guruh | Chegara | Kalit |
|---|---|---|
| Global | 120 / min | sessiya (yoki IP) |
| `POST /auth/telegram` | 10 / min | IP |
| `POST /auth/refresh` | 30 / min | IP |
| `POST /invite-codes/redeem` | 10 / min | sessiya |
| `POST /orders` | 10 / min | sessiya |
| Moliyaviy `POST` (topup/adjust) | 20 / min | sessiya |

Chegara oshsa → `429 RATE_LIMITED` + `Retry-After` header.

### 1.9 Idempotency

Moliyaviy amallar (`topup`, `adjust`) `Idempotency-Key` header'ini
**talab qiladi**. Bir xil kalit bilan takroriy so'rov — yangi tranzaksiya
yaratmaydi, avvalgi natijani qaytaradi.

Sababi: tarmoq uzilib, admin "To'ldirish" tugmasini ikki marta bossa,
balans ikki barobar to'lib ketmasligi kerak.

---

## 2. Xato kodlari katalogi

### Umumiy

| HTTP | Code | Qachon |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Zod validatsiyasi o'tmadi |
| 401 | `UNAUTHENTICATED` | Token yo'q yoki formati noto'g'ri |
| 401 | `INVALID_CREDENTIALS` | Token/initData yaroqsiz |
| 401 | `TOKEN_EXPIRED` | Access yoki refresh token muddati tugagan |
| 401 | `SESSION_REVOKED` | Sessiya bekor qilingan / token reuse aniqlandi |
| 403 | `FORBIDDEN` | Rol mos emas |
| 403 | `USER_BLOCKED` | Hisob bloklangan |
| 403 | `NO_ACTIVE_ROLE` | Faol rol yo'q |
| 403 | `ROLE_NOT_ASSIGNED` | So'ralgan rol biriktirilmagan |
| 403 | `ROLE_SUSPENDED` | Rol to'xtatilgan |
| 403 | `INSUFFICIENT_PERMISSION` | Ruxsat yetishmaydi |
| 403 | `OUT_OF_SCOPE` | Boshqa mahalla/do'kon/kuryer resursi |
| 404 | `NOT_FOUND` | Resurs topilmadi |
| 409 | `CONFLICT` | Unique constraint buzildi |
| 429 | `RATE_LIMITED` | So'rov chegarasi |
| 500 | `INTERNAL_ERROR` | Ichki xato |

### Domenga xos

| HTTP | Code | Qachon |
|---|---|---|
| 409 | `INVALID_ORDER_TRANSITION` | Status o'tishi state machine'da ruxsat etilmagan |
| 409 | `INSUFFICIENT_BALANCE` | Do'kon/kuryer balansi minimal chegaradan past |
| 409 | `STORE_INACTIVE` | Do'kon `INACTIVE` — buyurtma qabul qilmaydi |
| 409 | `COURIER_UNAVAILABLE` | Kuryer `INACTIVE` yoki band |
| 409 | `COURIER_NOT_IN_NEIGHBORHOOD` | Kuryer boshqa mahallada |
| 400 | `INVITE_CODE_INVALID` | Kod mavjud emas |
| 409 | `INVITE_CODE_ALREADY_USED` | Kod allaqachon ishlatilgan |
| 409 | `INVITE_CODE_EXPIRED` | Kod muddati o'tgan |
| 409 | `INVITE_CODE_REVOKED` | Kod bekor qilingan |
| 409 | `ROLE_ALREADY_ASSIGNED` | Bu rol allaqachon biriktirilgan |
| 409 | `STORE_ALREADY_CLAIMED` | Do'konning egasi allaqachon bor |
| 409 | `COURIER_ALREADY_CLAIMED` | Kuryer profili allaqachon egallangan |
| 422 | `NEIGHBORHOOD_NOT_RESOLVED` | Manzil bo'yicha mahalla aniqlanmadi |

---

## 3. Endpoint'lar

Belgilar: 🔓 autentifikatsiyasiz · 🔑 autentifikatsiya kerak

---

## 3.1 Auth (`/auth`)

### 🔓 POST /auth/telegram
Mini App login.

- **Rol:** —
- **Body:** `{ initData: string }` (max 4096)
- **200:** `{ data: AuthSession }`
- **Xatolar:** `400 VALIDATION_ERROR` · `401 INVALID_CREDENTIALS` (imzo/eskirgan) · `403 USER_BLOCKED` · `429 RATE_LIMITED`

`AuthSession` = `{ accessToken, refreshToken, expiresIn, user, roles[], activeRole, permissions[] }`

### 🔓 POST /auth/telegram/widget
Admin Panel login (Telegram Login Widget — web).

> Parol maydoni schema'da yo'q. Admin panel ham Telegram identity'sidan
> foydalanadi. Widget'ning hash algoritmi Mini App'dan **farq qiladi**:
> `secret = SHA256(botToken)`, `HMAC('WebAppData', ...)` emas.

- **Rol:** —
- **Body:** `{ id, first_name, last_name?, username?, photo_url?, auth_date, hash }`
- **200:** `{ data: AuthSession }`
- **Xatolar:** `401 INVALID_CREDENTIALS` · `403 FORBIDDEN` (SUPER_ADMIN/ADMIN roli yo'q) · `429 RATE_LIMITED`

### 🔓 POST /auth/refresh
- **Body:** `{ refreshToken: string }`
- **200:** `{ data: AuthSession }`
- **Xatolar:** `401 INVALID_CREDENTIALS` · `401 TOKEN_EXPIRED` · `401 SESSION_REVOKED` (reuse aniqlandi → butun oila yopiladi) · `403 USER_BLOCKED`

### 🔑 POST /auth/logout
- **Body:** `{ refreshToken?: string, allDevices?: boolean }`
- **204:** —
- **Xatolar:** `401 UNAUTHENTICATED`

### 🔑 GET /auth/me
Joriy auth kontekstini qaytaradi (UI shu asosda quriladi).

- **200:** `{ data: { userId, telegramId, roles[], activeRole, permissions[] } }`
- **Xatolar:** `401` · `403 NO_ACTIVE_ROLE`

### 🔑 POST /auth/roles/switch
Doimiy rol almashtirish. **Yangi huquq bermaydi** — faqat mavjud `UserRole`lar orasidan tanlaydi.

- **Body:** `{ userRoleId: uuid }`
- **200:** `{ data: { activeRole, permissions[] } }`
- **Xatolar:** `403 ROLE_NOT_ASSIGNED` · `403 ROLE_SUSPENDED`

---

## 3.2 Users (`/users`)

### 🔑 GET /users/me
- **Rol:** har qanday
- **200:** `{ data: { id, telegramId, firstName, lastName, telegramUsername, phoneNumber, createdAt } }`

### 🔑 PATCH /users/me
- **Body:** `{ phoneNumber?: string (E.164), firstName?, lastName? }`
- **200:** `{ data: User }`
- **Xatolar:** `400 VALIDATION_ERROR` · `409 CONFLICT` (telefon band)

### 🔑 GET /users
- **Rol:** `SUPER_ADMIN` (o'z mahallasi) · `ADMIN` (global)
- **Permission:** `user:read:neighborhood` | `user:read:all`
- **Query:** `page, limit, sort(createdAt|firstName), search, role, isBlocked, neighborhoodId(ADMIN)`
- **200:** `{ data: UserListItem[], meta }`
- **Xatolar:** `403 INSUFFICIENT_PERMISSION`

### 🔑 GET /users/:userId
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **200:** `{ data: UserDetail }` (rollar, mahallalar, buyurtma soni bilan)
- **Xatolar:** `403 OUT_OF_SCOPE` · `404 NOT_FOUND`

\* `SUPER_ADMIN` faqat o'z mahallasida roli bor userni ko'radi.

### 🔑 POST /users/:userId/block
- **Rol:** `ADMIN` · **Permission:** `user:block`
- **Body:** `{ reason: string }`
- **200:** `{ data: { id, isBlocked: true } }`
- **Yon ta'sir:** barcha sessiyalar bekor qilinadi (`tokenVersion++`), auth cache tozalanadi, `AuditLog` yoziladi
- **Xatolar:** `403` · `404`

### 🔑 POST /users/:userId/unblock
- **Rol:** `ADMIN` · **Body:** `{ reason: string }` · **200:** `{ data: { id, isBlocked: false } }`

### 🔑 DELETE /users/:userId/sessions
Majburiy chiqarish (barcha qurilmadan).

- **Rol:** `ADMIN` · **204:** — · **Xatolar:** `403` · `404`

---

## 3.3 Roles (`/roles`, `/user-roles`)

### 🔑 GET /roles
Ma'lumotnoma ro'yxat (5 ta rol).

- **Rol:** `SUPER_ADMIN` · `ADMIN`
- **200:** `{ data: [{ id, name }] }`

### 🔑 GET /users/:userId/roles
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **200:** `{ data: RoleAssignment[] }`

### 🔑 POST /users/:userId/roles
Qo'lda rol biriktirish (invite code'siz — istisno yo'l).

- **Rol:** `ADMIN` · **Permission:** `user:assign_role`
- **Body:** `{ role: RoleName, neighborhoodId?: uuid, storeId?: uuid, courierId?: uuid }`
- **201:** `{ data: RoleAssignment }`
- **Yon ta'sir:** auth cache invalidatsiya + `AuditLog`
- **Xatolar:** `400 VALIDATION_ERROR` (rol↔mahalla mosligi) · `409 ROLE_ALREADY_ASSIGNED` · `409 STORE_ALREADY_CLAIMED`

### 🔑 PATCH /user-roles/:userRoleId/suspend
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Body:** `{ reason: string }`
- **200:** `{ data: RoleAssignment }`
- **Yon ta'sir:** cache invalidatsiya → **keyingi so'rovdayoq** kuchga kiradi
- **Xatolar:** `403 OUT_OF_SCOPE` · `404`

### 🔑 PATCH /user-roles/:userRoleId/activate
- **Rol:** `SUPER_ADMIN`* · `ADMIN` · **200:** `{ data: RoleAssignment }`

### 🔑 DELETE /user-roles/:userRoleId
- **Rol:** `ADMIN` · **204:** —
- **Xatolar:** `409 CONFLICT` (bu userning yagona roli — o'chirilsa tizimga kira olmaydi)

---

## 3.4 Neighborhoods (`/neighborhoods`)

### 🔑 GET /neighborhoods
- **Rol:** har qanday · **Permission:** `neighborhood:read`
- **Query:** `page, limit, sort(name|createdAt), search, isActive`
- **200:** `{ data: Neighborhood[], meta }`

### 🔑 GET /neighborhoods/:id
- **200:** `{ data: Neighborhood }` · **Xatolar:** `404`

### 🔑 GET /neighborhoods/resolve
Koordinata → mahalla (buyurtma manzilini bog'lash uchun).

- **Query:** `lat: number, lng: number`
- **200:** `{ data: { neighborhoodId, name, distanceMeters } }`
- **Xatolar:** `400 VALIDATION_ERROR` · `422 NEIGHBORHOOD_NOT_RESOLVED`

### 🔑 POST /neighborhoods
- **Rol:** `ADMIN` · **Permission:** `neighborhood:manage`
- **Body:** `{ name, region?, centerLat?, centerLng?, radiusMeters? }`
- **201:** `{ data: Neighborhood }`
- **Xatolar:** `409 CONFLICT` (`name+region` unique)

### 🔑 PATCH /neighborhoods/:id
- **Rol:** `ADMIN` · **Body:** yuqoridagi maydonlar + `isActive?`
- **200:** `{ data: Neighborhood }`

### 🔑 DELETE /neighborhoods/:id
Soft delete (`isActive = false`). Hard delete yo'q — `onDelete: Restrict`.

- **Rol:** `ADMIN` · **204:** —
- **Xatolar:** `409 CONFLICT` (faol do'kon/kuryer bor)

### 🔑 GET /neighborhoods/:id/stats
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **200:** `{ data: { storeCount, courierCount, activeOrderCount, completedOrdersToday } }`

---

## 3.5 Stores (`/stores`)

### 🔑 GET /stores
Rolga qarab qamrov o'zgaradi (§1.7).

- **Rol:** har qanday · **Permission:** `store:read`
- **Query:** `page, limit, sort(name|createdAt), search, category, status(admin), neighborhoodId(ADMIN)`
- **200:** `{ data: StoreListItem[], meta }`
- **Izoh:** `CUSTOMER` uchun faqat **o'z mahallasidagi `ACTIVE`** do'konlar (biznes qoida #14)

### 🔑 GET /stores/:id
- **200:** `{ data: StoreDetail }` · **Xatolar:** `403 OUT_OF_SCOPE` · `404`

### 🔑 GET /stores/me
- **Rol:** `STORE_OWNER`
- **200:** `{ data: StoreDetail & { balance } }`
- **Xatolar:** `403 FORBIDDEN` · `404` (rol do'konga bog'lanmagan)

### 🔑 POST /stores
Biznes qoida #5 — faqat Super Admin yaratadi.

- **Rol:** `SUPER_ADMIN` · **Permission:** `store:create`
- **Body:** `{ name, category?, address?, phoneNumber?, neighborhoodId }`
- **201:** `{ data: Store }` — `status: INACTIVE`, `Balance(0)` bilan birga yaratiladi
- **Xatolar:** `403 OUT_OF_SCOPE` (boshqa mahalla) · `404` (mahalla yo'q)

### 🔑 PATCH /stores/:id
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Body:** `{ name?, category?, address?, phoneNumber?, neighborhoodId?(ADMIN) }`
- **200:** `{ data: Store }`

### 🔑 PATCH /stores/me
Do'konchining o'z ma'lumotini tahrirlashi (cheklangan maydonlar).

- **Rol:** `STORE_OWNER` · **Permission:** `store:manage:own`
- **Body:** `{ phoneNumber?, address?, category? }` — **`name` va `neighborhoodId` o'zgartirib bo'lmaydi**
- **200:** `{ data: Store }`

### 🔑 PATCH /stores/:id/status
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Body:** `{ status: "ACTIVE" | "INACTIVE", reason?: string }`
- **200:** `{ data: Store }`
- **Xatolar:** `409 CONFLICT` (egasi yo'q do'konni `ACTIVE` qilib bo'lmaydi)

---

## 3.6 Couriers (`/couriers`)

### 🔑 GET /couriers
- **Rol:** `STORE_OWNER` (kuryer tanlash uchun) · `SUPER_ADMIN`* · `ADMIN`
- **Permission:** `courier:read:neighborhood` | `courier:manage:all`
- **Query:** `page, limit, sort(fullName|createdAt), search, status, isOnline`
- **200:** `{ data: CourierListItem[], meta }`
- **Izoh:** `STORE_OWNER` uchun faqat **o'z mahallasidagi `ACTIVE` + `isOnline`** kuryerlar

### 🔑 GET /couriers/:id
- **200:** `{ data: CourierDetail }` · **Xatolar:** `403 OUT_OF_SCOPE` · `404`

### 🔑 GET /couriers/me
- **Rol:** `COURIER`
- **200:** `{ data: CourierDetail & { balance, activeOrder? } }`

### 🔑 POST /couriers
Biznes qoida #6.

- **Rol:** `SUPER_ADMIN` · **Permission:** `courier:create`
- **Body:** `{ fullName, phoneNumber?, vehicleType?, neighborhoodId }`
- **201:** `{ data: Courier }` — `status: INACTIVE`, `Balance(0)` bilan
- **Xatolar:** `403 OUT_OF_SCOPE`

### 🔑 PATCH /couriers/:id
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Body:** `{ fullName?, phoneNumber?, vehicleType? }`

### 🔑 PATCH /couriers/:id/status
Admin darajasidagi yoqish/o'chirish.

- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Body:** `{ status: "ACTIVE" | "INACTIVE", reason?: string }`
- **200:** `{ data: Courier }`

### 🔑 PATCH /couriers/me/availability
Kuryerning o'z smenasi (online/offline) — admin statusidan **farqli**.

- **Rol:** `COURIER` · **Permission:** `courier:update_status:own`
- **Body:** `{ isOnline: boolean }`
- **200:** `{ data: { courierId, isOnline } }`
- **Yon ta'sir:** WebSocket `mahalla:{id}:couriers` room'iga broadcast
- **Xatolar:** `403 FORBIDDEN` (kuryer `INACTIVE` — online bo'la olmaydi) · `409 CONFLICT` (faol yetkazish bor, offline bo'lib bo'lmaydi)

---

## 3.7 Invite Codes (`/invite-codes`)

### 🔑 POST /invite-codes
Biznes qoida #7, #8, #10.

- **Rol:** `SUPER_ADMIN` · `ADMIN` · **Permission:** `invite:create`
- **Body:** `{ type: "STORE_OWNER" | "COURIER", storeId?: uuid, courierId?: uuid, expiresAt?: ISO8601 }`
  - `type=STORE_OWNER` → `storeId` majburiy; `type=COURIER` → `courierId` majburiy (XOR)
- **201:** `{ data: { id, code, type, expiresAt, status } }`
- **Xatolar:** `400 VALIDATION_ERROR` (XOR buzildi) · `403 OUT_OF_SCOPE` · `409 STORE_ALREADY_CLAIMED` · `409 COURIER_ALREADY_CLAIMED`

### 🔑 GET /invite-codes
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Query:** `page, limit, sort(createdAt|expiresAt), type, status, storeId, courierId`
- **200:** `{ data: InviteCode[], meta }`

### 🔑 GET /invite-codes/:id
- **200:** `{ data: InviteCodeDetail }` (kim ishlatgani bilan)

### 🔑 POST /invite-codes/:id/revoke
- **Rol:** `SUPER_ADMIN`* · `ADMIN` · **Permission:** `invite:revoke`
- **200:** `{ data: { id, status: "REVOKED" } }`
- **Xatolar:** `409 INVITE_CODE_ALREADY_USED` (ishlatilganini bekor qilib bo'lmaydi)

### 🔑 POST /invite-codes/redeem
Biznes qoida #9 — **bir martalik**.

- **Rol:** har qanday autentifikatsiyalangan user · **Permission:** `invite:redeem`
- **Body:** `{ code: string }`
- **200:** `{ data: { role, userRoleId, storeId?, courierId?, neighborhoodId } }`
- **Yon ta'sir:** yangi `UserRole` yaratiladi, kod `USED` bo'ladi, auth cache invalidatsiya, `AuditLog`
- **Atomiklik:** `SELECT ... FOR UPDATE` + tranzaksiya — ikki user bir kodni bir vaqtda ishlata olmaydi
- **Xatolar:** `400 INVITE_CODE_INVALID` · `409 INVITE_CODE_ALREADY_USED` · `409 INVITE_CODE_EXPIRED` · `409 INVITE_CODE_REVOKED` · `409 ROLE_ALREADY_ASSIGNED` · `429 RATE_LIMITED`

---

## 3.8 Orders (`/orders`)

> **Diqqat:** joriy schema'da `Product`/`OrderItem` yo'q. Buyurtma —
> matnli tavsif (`customerNote`) + do'kon belgilaydigan summa.
> Batafsil: §4.1.

### 🔑 POST /orders
- **Rol:** `CUSTOMER` · **Permission:** `order:create`
- **Body:** `{ storeId: uuid, deliveryAddress: string, customerNote: string, deliveryLat?: number, deliveryLng?: number }`
- **201:** `{ data: Order }` — `status: PENDING_STORE_CONFIRMATION`, `orderCode` (6 xonali), `subtotalAmount: "0"`
- **Izoh:** summa maydonlari body'da **yo'q** (§4.1) — narxni do'konchi `confirm` bosqichida belgilaydi
- **Yon ta'sir:** WebSocket → `store:{storeId}`; Telegram bildirishnoma do'konchiga
- **Xatolar:** `403 OUT_OF_SCOPE` (do'kon boshqa mahallada) · `404` · `409 STORE_INACTIVE` · `409 INSUFFICIENT_BALANCE` (do'kon balansi past) · `429 RATE_LIMITED`

### 🔑 GET /orders
- **Rol:** har qanday (qamrov §1.7 bo'yicha)
- **Query:** `page, limit, sort(createdAt|status), status, storeId, courierId, from, to, neighborhoodId(ADMIN)`
- **200:** `{ data: OrderListItem[], meta }`

### 🔑 GET /orders/:id
- **200:** `{ data: OrderDetail }` (customer, store, courier, statusHistory bilan)
- **Xatolar:** `403 OUT_OF_SCOPE` · `404`

### 🔑 GET /orders/by-code/:orderCode
6 xonali kod bo'yicha qidirish (qoida #16).

- **Rol:** har qanday (qamrov bilan)
- **200:** `{ data: OrderDetail }`
- **Xatolar:** `404` · `429 RATE_LIMITED` (kod enumeration'dan himoya — **qattiq limit shart**)

### 🔑 GET /orders/:id/history
- **200:** `{ data: OrderStatusHistory[] }`

### Status o'tishlari

Har biri `409 INVALID_ORDER_TRANSITION` berishi mumkin (state machine ruxsat bermasa).

| Endpoint | Rol | Body | Natija status |
|---|---|---|---|
| `POST /orders/:id/confirm` | `STORE_OWNER` | `{ subtotalAmount, deliveryFee }` | `CONFIRMED_BY_STORE` |
| `POST /orders/:id/reject` | `STORE_OWNER` | `{ reason }` | `REJECTED_BY_STORE` |
| `POST /orders/:id/assign-courier` | `STORE_OWNER` | `{ courierId }` | `AWAITING_COURIER` |
| `POST /orders/:id/accept` | `COURIER` | — | `COURIER_ASSIGNED` |
| `POST /orders/:id/decline` | `COURIER` | `{ reason? }` | `CONFIRMED_BY_STORE` (qayta tanlash) |
| `POST /orders/:id/pickup` | `COURIER` | — | `PICKED_UP` |
| `POST /orders/:id/deliver` | `COURIER` | — | `COMPLETED` ⚠ |
| `POST /orders/:id/fail` | `COURIER` | `{ reason }` | `FAILED_DELIVERY` |
| `POST /orders/:id/cancel` | `CUSTOMER` / `SUPER_ADMIN` / `ADMIN` | `{ reason }` | `CANCELLED_BY_*` |

**⚠ `/deliver` — eng muhim endpoint.** Bitta DB tranzaksiyasida:
1. `status → DELIVERED → COMPLETED`
2. `OrderStatusHistory` yozuvlari
3. Do'kon balansidan `commission.store.amount` yechish (`BalanceTransaction`, `DEBIT`)
4. Kuryer balansidan `commission.courier.amount` yechish (`BalanceTransaction`, `DEBIT`)
5. `Order.deliveredAt`, `completedAt`

Komissiya `SystemSettings`dan o'qiladi — `Order.totalAmount`dan
hisoblanmaydi (§4.4).

Biri xato bersa — **hammasi rollback**. Aks holda buyurtma yopilib, pul yechilmay qolishi mumkin.

- **Xatolar (deliver):** `403 OUT_OF_SCOPE` · `409 INVALID_ORDER_TRANSITION` · `409 INSUFFICIENT_BALANCE`

**Cancel qoidasi:** `CUSTOMER` do'kon **mahsulot summasini kiritgunga** qadar bekor qila oladi (ya'ni `subtotalAmount = 0` bo'lgan `NEW` / `WAITING_FOR_STORE` / `STORE_ACCEPTED`); keyin `409 INVALID_ORDER_TRANSITION`. Chegara "qabul qilish" emas, aynan **summa** — qabul qilish `POST /orders/:id/confirm` da summasiz va darhol bo'ladi, summa esa `POST /orders/:id/ready` da kiritiladi. Qoida yagona funksiyada: `canCustomerCancelOrder` (`@qorgon/shared`), mini-app tugmani xuddi shu funksiya bilan ko'rsatadi. `SUPER_ADMIN`/`ADMIN` istalgan bosqichda (`order:cancel:any`).

---

## 3.9 Balance (`/balances`)

### 🔑 GET /balances/me
- **Rol:** `STORE_OWNER` · `COURIER` · **Permission:** `balance:read:own`
- **200:** `{ data: { id, amount, currency, ownerType, updatedAt } }`

### 🔑 GET /balances/me/transactions
- **Query:** `page, limit, sort(createdAt), type, from, to`
- **200:** `{ data: BalanceTransaction[], meta }`

### 🔑 GET /balances
- **Rol:** `SUPER_ADMIN`* · `ADMIN`
- **Query:** `page, limit, sort(amount|updatedAt), ownerType, minAmount, maxAmount, search`
- **200:** `{ data: BalanceListItem[], meta }` — do'kon/kuryer nomi bilan

### 🔑 GET /balances/:id
### 🔑 GET /balances/:id/transactions
- **Rol:** `SUPER_ADMIN`* · `ADMIN`

### 🔑 POST /balances/:id/topup
Biznes qoida #22 — qo'lda to'ldirish.

- **Rol:** `SUPER_ADMIN`* · `ADMIN` · **Permission:** `balance:topup`
- **Header:** `Idempotency-Key: <uuid>` — **majburiy**
- **Body:** `{ amount: string (decimal, > 0), note?: string }`
- **200:** `{ data: { balance, transaction } }`
- **Yon ta'sir:** `BalanceTransaction(TOPUP, CREDIT)` + `AuditLog`
- **Xatolar:** `400 VALIDATION_ERROR` (`amount ≤ 0`) · `403 OUT_OF_SCOPE` · `404` · `409 CONFLICT` (idempotency kaliti boshqa tana bilan)

### 🔑 POST /balances/:id/adjust
Xatoni tuzatish (ikki tomonlama).

- **Rol:** `ADMIN` · **Permission:** `balance:adjust`
- **Header:** `Idempotency-Key` majburiy
- **Body:** `{ direction: "CREDIT" | "DEBIT", amount: string, reason: string }` — `reason` **majburiy**
- **200:** `{ data: { balance, transaction } }`

> `amount` har doim **string** sifatida uzatiladi. JS `number` — IEEE-754
> float, u pul qiymatlarini aniq ifodalay olmaydi (`0.1 + 0.2 !== 0.3`).

---

## 3.10 Settings (`/settings`)

### 🔑 GET /settings/public
Do'konchi/kuryer ko'rishi kerak bo'lgan sozlamalar (komissiya foizi va h.k.).

- **Rol:** har qanday · **200:** `{ data: { commissionStoreAmount, commissionCourierAmount, minBalanceThreshold, orderConfirmTimeoutMinutes } }`

### 🔑 GET /settings
- **Rol:** `ADMIN` · **Permission:** `settings:manage`
- **200:** `{ data: SystemSetting[] }`

### 🔑 GET /settings/:key
- **Rol:** `ADMIN` · **200:** `{ data: SystemSetting }` · **Xatolar:** `404`

### 🔑 PUT /settings/:key
- **Rol:** `ADMIN`
- **Body:** `{ value: string, description?: string }`
- **200:** `{ data: SystemSetting }`
- **Yon ta'sir:** `AuditLog` (eski→yangi qiymat `metadata`da)
- **Xatolar:** `400 VALIDATION_ERROR` (kalitga xos tekshiruv — masalan komissiya musbat son bo'lishi kerak)

---

## 3.11 Admin (`/admin`)

### 🔑 GET /admin/dashboard
- **Rol:** `SUPER_ADMIN` (o'z mahallasi) · `ADMIN` (global)
- **Query:** `from?, to?`
- **200:** `{ data: { orders: { total, byStatus }, stores: { total, active }, couriers: { total, active, online }, revenue: { commissionCollected }, lowBalanceCount } }`

### 🔑 GET /admin/reports/orders
- **Query:** `from, to, groupBy(day|week|month), neighborhoodId(ADMIN), storeId?, courierId?`
- **200:** `{ data: [{ period, count, completedCount, cancelledCount, totalAmount }] }`

### 🔑 GET /admin/reports/revenue
- **200:** `{ data: [{ period, storeCommission, courierCommission, total }] }`

### 🔑 GET /admin/reports/couriers
- **200:** `{ data: [{ courierId, fullName, deliveredCount, failedCount, commissionPaid }] }`

> Hisobot endpoint'lari og'ir. Ular uchun `limit` majburiy va sana oralig'i
> maksimal 1 yil bilan cheklanadi (`400 VALIDATION_ERROR` aks holda).

### 🔑 GET /admin/telegram/unreachable
Bot bildirishnomasi yetib bormayotgan foydalanuvchilar.

- **Rol:** `SUPER_ADMIN` (o'z mahallasi) · `ADMIN` (global)
- **200:** `{ data: [{ userId, fullName, phoneNumber, telegramUsername, role, storeName, courierName, neighborhoodName, unreachableAt, reason }], meta: { total } }`

> Foydalanuvchi botni bloklagan yoki hech qachon `/start` bosmagan bo'lsa,
> Telegram `sendMessage` ni 403 (yoki `400 chat not found`) bilan rad etadi
> va push jimgina yo'qoladi — do'konchi yangi buyurtmadan behabar qoladi.
> Holat ikki manbadan yoziladi: yuborish xatosi va `my_chat_member`
> webhook'i. Ikkinchisi ishlashi uchun `setWebhook` da `allowed_updates`
> ichida `my_chat_member` bo'lishi SHART — `pnpm telegram:setup --apply`.

---

## 3.12 Audit Logs (`/audit-logs`)

### 🔑 GET /audit-logs
Biznes qoida #24.

- **Rol:** `SUPER_ADMIN`* · `ADMIN` · **Permission:** `audit:read:neighborhood` | `audit:read:all`
- **Query:** `page, limit, sort(createdAt), actorUserId, action, entityType, entityId, from, to`
- **200:** `{ data: AuditLogItem[], meta }`

\* `SUPER_ADMIN` uchun qamrov cheklovi murakkab: `AuditLog`da `neighborhoodId`
maydoni **yo'q**. Batafsil: §4.3.

### 🔑 GET /audit-logs/:id
- **200:** `{ data: AuditLogDetail }` (`metadata` bilan)

> **Yozish endpoint'i yo'q.** `AuditLog` faqat servis qatlamidan yoziladi.
> HTTP orqali yozish imkoniyati bo'lsa, audit trail'ga soxta yozuv
> kiritish mumkin bo'lardi.

---

## 4. Qabul qilingan qarorlar va schema delta

### 4.1 Katalogsiz buyurtma ✅ QAROR QILINDI

`Product`/`OrderItem` modellari **MVP'ga kiritilmaydi**. Buyurtma oqimi:

1. Mijoz do'kon tanlaydi va matn bilan yozadi (`customerNote`)
2. Do'konchi tasdiqlashda summani qo'lda kiritadi
   (`POST /orders/:id/confirm { subtotalAmount, deliveryFee }`)
3. `Order.totalAmount = subtotalAmount + deliveryFee` — server hisoblaydi

**Oqibatlari:**
- `POST /orders` da summa maydonlari **yo'q** — mijoz narxni belgilamaydi
- `Order.subtotalAmount`/`totalAmount` buyurtma yaratilganda `0` bo'ladi,
  `confirm` bosqichida to'ldiriladi
- Savat, mahsulot qidiruvi, narx tarixi — MVP'dan tashqarida

> Bu qaytarib bo'ladigan qaror: keyinchalik `Product`/`OrderItem` qo'shilsa,
> `POST /orders` body'siga ixtiyoriy `items[]` qo'shiladi va eski matnli
> oqim ishlashda davom etadi.

### 4.2 Kuryer online/offline holati

Schema'da `CourierStatus` faqat `ACTIVE`/`INACTIVE` (admin darajasi).
Lekin `PATCH /couriers/me/availability` uchun **smena holati** kerak —
bular ikki xil narsa:

- `status: ACTIVE` — "bu kuryer tizimda ishlashga ruxsat etilgan" (admin qaror qiladi)
- `isOnline: true` — "hozir buyurtma qabul qilyapti" (kuryer o'zi boshqaradi)

**Taklif:** `Courier` modeliga `isOnline Boolean @default(false)` va
`lastSeenAt DateTime?` qo'shish, joriy holatni Redis'da ham dublikatlash
(WebSocket presence uchun). Schema delta talab qilinadi.

### 4.3 `AuditLog` qamrovi

`SUPER_ADMIN` faqat o'z mahallasidagi loglarni ko'rishi kerak, lekin
`AuditLog`da `neighborhoodId` maydoni yo'q. Uch variant:

1. `AuditLog.neighborhoodId String? @db.Uuid` qo'shish (**tavsiya** — eng sodda va tez)
2. Har safar `entityType`+`entityId` orqali join qilish (sekin, murakkab)
3. `SUPER_ADMIN`ga audit log bermaslik (funksionallikni yo'qotish)

### 4.4 Komissiya — qat'iy summa ✅ QAROR QILINDI

Komissiya **buyurtma summasiga bog'liq emas**. `SystemSettings`da:

| Kalit | Namuna qiymat | Izoh |
|---|---|---|
| `commission.store.amount` | `"3000"` | Har bir tugallangan buyurtma uchun do'kondan |
| `commission.courier.amount` | `"2000"` | Har bir tugallangan buyurtma uchun kuryerdan |
| `balance.min_threshold` | `"10000"` | Bundan past balansda yangi buyurtma qabul qilinmaydi |

**Nega foiz emas:** buyurtma summasini do'konchining o'zi kiritadi (§4.1),
shuning uchun foiz modeli manipulyatsiyaga ochiq bo'lardi — do'konchi past
summa yozib komissiyani kamaytira olardi. Qat'iy summa bu vektorni butunlay
yopadi va hisoblashni ham soddalashtiradi.

**Oqibati:** `POST /orders/:id/deliver` tranzaksiyasida komissiya
`SystemSettings`dan o'qiladi, `Order.totalAmount`dan **hisoblanmaydi**.

> Mahalla darajasidagi override MVP'da yo'q. Kerak bo'lsa keyinchalik
> `Neighborhood.commissionStoreAmount Decimal?` qo'shiladi va servis
> "mahalla qiymati → global qiymat" tartibida o'qiydi.

### 4.5 Idempotency saqlash

`Idempotency-Key` uchun jadval yoki Redis kerak. **Tavsiya:** Redis
(`idem:{userId}:{key}` → natija JSON, TTL 24 soat). Alohida
`IdempotencyKey` jadvali ham mumkin, lekin moliyaviy amallar kam
bo'lgani uchun Redis yetarli.

---

## 5. Endpoint xulosasi

| Modul | Endpoint soni |
|---|---|
| Auth | 6 |
| Users | 7 |
| Roles | 6 |
| Neighborhoods | 7 |
| Stores | 7 |
| Couriers | 7 |
| Invite Codes | 5 |
| Orders | 13 |
| Balance | 7 |
| Settings | 4 |
| Admin | 4 |
| Audit Logs | 2 |
| **Jami** | **75** |
