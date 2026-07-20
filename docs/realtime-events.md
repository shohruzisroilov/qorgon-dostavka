# Real-time event'lar shartnomasi

Transport: **raw WebSocket** (`@fastify/websocket`), Socket.IO emas.

> **Nega Socket.IO emas.** Socket.IO o'z ustki protokoli, room'lari va
> qayta ulanish mantiqini olib keladi — lekin bizga kerak bo'lgan yagona
> narsa server → client bir tomonlama oqim edi. Room'lar o'rniga
> auditoriya kalitlari (`audience.ts`) ishlatiladi, ular server tomonda
> tasdiqlangan identity'dan hosil bo'ladi. Socket.IO room'iga esa client
> `join` so'rovi bilan kira olardi — bu bizning izolyatsiya modelimizga
> qarshi. Ustiga, Telegram mini-app bundle hajmi muhim.

Endpoint: `GET /api/v1/ws`

Manbalar:

- Shartnoma tiplari: [packages/types/src/realtime.ts](../packages/types/src/realtime.ts)
- Yo'naltirish: [apps/api/src/modules/websocket/audience.ts](../apps/api/src/modules/websocket/audience.ts)
- Transport: [apps/api/src/modules/websocket/websocket.service.ts](../apps/api/src/modules/websocket/websocket.service.ts)
- Chiqarish: [apps/api/src/modules/websocket/realtime.publisher.ts](../apps/api/src/modules/websocket/realtime.publisher.ts)
- Client: [apps/mini-app/src/hooks/useRealtime.ts](../apps/mini-app/src/hooks/useRealtime.ts)

---

## 1. Ulanish va autentifikatsiya

### Qo'l siqish (handshake)

```
client → GET /api/v1/ws                    (token YO'Q)
client → { "type": "AUTH", "token": "<JWT>", "role": "COURIER", "lastSeq": 128 }
server → { "type": "READY", "seq": 141, "replayed": 3, "heartbeatIntervalMs": 25000 }
server → { "seq": 129, "type": "...", "ts": "...", "data": {...} }   ← tiklangan
server → { "seq": 130, ... }
```

**Token URL'da EMAS.** Query string nginx access log'iga to'liq yoziladi,
`Referer` orqali chiqib ketishi va brauzer tarixida qolishi mumkin.
Shuning uchun u birinchi WebSocket freym'i ichida yuboriladi.

Auth freym'i **10 soniya** ichida kelmasa, ulanish `4002` bilan yopiladi.
Auth'gacha maksimal freym hajmi — 4 KB.

### Serverdagi tekshiruvlar

| Tekshiruv | Muvaffaqiyatsizlikda |
|---|---|
| JWT imzosi, `iss`/`aud`, HS256 | `4001 UNAUTHORIZED` |
| `identity.isBlocked` | `4003 FORBIDDEN` (qayta urinilmaydi) |
| `payload.ver === identity.tokenVersion` | `4004 SESSION_REVOKED` |
| `resolveActiveRole(identity, role)` | `4001 UNAUTHORIZED` |

`role` — client so'rovi, lekin u **identity'ga qarshi tekshiriladi**.
Foydalanuvchida bo'lmagan rol so'ralsa, resolver xato beradi.

### Sessiya davomida

Access token muddati (`exp`) ulanishda saqlanadi. Muddati o'tgach,
heartbeat siklida ulanish `4001` bilan **yopiladi** — client yangi token
bilan qayta ulanadi. Busiz WS ulanishi soatlab ochiq turib, bekor
qilingan sessiya huquqlari bilan ishlab ketardi.

---

## 2. Yo'naltirish modeli — "faqat o'ziga tegishli"

Har bir ulanish tasdiqlangan identity'dan **auditoriya kalitlari**
to'plamini oladi. Client hech qachon kanal so'ray olmaydi.

| Kalit | Kimga beriladi |
|---|---|
| `user:<userId>:<role>` | Har bir ulanishga |
| `store:<storeId>` | Faqat `STORE_OWNER` roli faol bo'lsa |
| `courier:<courierId>` | Faqat `COURIER` roli faol bo'lsa |
| `neighborhood:<id>` | Faqat `SUPER_ADMIN` |
| `role:ADMIN` | Faqat `ADMIN` |

Rol kalitning bir qismi: bitta odam ham mijoz, ham do'konchi bo'lishi
mumkin — **mijoz sifatida ulanganda do'kon event'larini olmaydi**.

### Payload proyeksiyasi

Payload **qabul qiluvchiga qarab** tuziladi, amalni bajaruvchiga qarab
emas:

| Maydon | Mijoz | Do'kon | Kuryer | Admin |
|---|---|---|---|---|
| `customerName`, `customerPhone` | ✅ | ✅ | ⚠️ faqat qabul qilgandan keyin | ✅ |
| `deliveryAddress` | ✅ | ✅ | ⚠️ faqat qabul qilgandan keyin | ✅ |
| `courierName` | ✅ | ✅ | ✅ | ✅ |
| `totalAmount` | ✅ | ✅ | ✅ | ✅ |

⚠️ **Kuryer chegarasi:** biriktirilgan, lekin hali qabul qilmagan kuryer
mijoz telefonini va manzilini **ko'rmaydi**. U buyurtmani rad etishi
mumkin — shundan keyin bu ma'lumot unda qolib ketmasligi kerak.

---

## 3. Event katalogi

Har bir domen event'i shu konvertda keladi:

```json
{ "seq": 141, "type": "ORDER_STATUS_CHANGED", "ts": "2026-07-19T10:22:31.004Z", "data": { } }
```

### 1. `ORDER_CREATED`

| | |
|---|---|
| **Emitter** | `OrderService.create()` — tranzaksiya commit'idan keyin |
| **Receiver** | Mijoz (`user:<id>:CUSTOMER`), super-admin, admin |
| **Payload** | `OrderEventPayload` |
| **Authorization** | Faqat buyurtma egasi + mahalla admini. Boshqa mijozlar ko'rmaydi |
| **Reconnection** | Buferda; `lastSeq` bo'yicha tiklanadi |

### 2. `STORE_ORDER_RECEIVED`

| | |
|---|---|
| **Emitter** | `OrderService.create()` |
| **Receiver** | `store:<storeId>` |
| **Payload** | `OrderEventPayload` + `expiresAt` |
| **Authorization** | Faqat aynan shu do'kon egasi |
| **Reconnection** | Buferda. **Muhim:** taymer ketayotgani uchun do'kon uzilib qaytsa, bu event yo'qolmasligi shart |

### 3. `STORE_ORDER_ACCEPTED`

| | |
|---|---|
| **Emitter** | `OrderService.confirmByStore()` |
| **Receiver** | Mijoz, do'kon, adminlar (kuryer hali yo'q) |
| **Payload** | `OrderEventPayload` (narx belgilangan) |
| **Authorization** | Ishtirokchilar |
| **Reconnection** | Buferda |

Yonida `ORDER_TIMER_TICK` (`remainingSeconds: 0`) ham chiqadi — client
countdown'ni darhol o'chiradi.

### 4. `COURIER_ORDER_ASSIGNED`

| | |
|---|---|
| **Emitter** | `OrderService.assignCourier()` |
| **Receiver** | `courier:<courierId>` + mijoz + do'kon + adminlar |
| **Payload** | `OrderEventPayload` — **kuryerga mijoz kontakti YASHIRILGAN** |
| **Authorization** | Faqat biriktirilgan kuryer |
| **Reconnection** | Buferda |

### 5. `COURIER_ORDER_ACCEPTED`

| | |
|---|---|
| **Emitter** | `OrderService.acceptCourierAssignment()` |
| **Receiver** | Ishtirokchilar |
| **Payload** | `OrderEventPayload` — endi kuryer mijoz kontaktini **ko'radi** |
| **Authorization** | Ishtirokchilar |
| **Reconnection** | Buferda |

### 6. `COURIER_ORDER_REJECTED`

| | |
|---|---|
| **Emitter** | `OrderService.rejectCourierAssignment()` |
| **Receiver** | Ishtirokchilar **+ rad etgan kuryer alohida** |
| **Payload** | `OrderEventPayload` (`courierId` endi `null`) |
| **Authorization** | Ishtirokchilar |
| **Reconnection** | Buferda |

Rad etgan kuryer alohida qo'shiladi: `order.courierId` allaqachon `null`,
shuning uchun u odatiy fan-out'ga tushmaydi — lekin buyurtma uning
ro'yxatidan yo'qolishi kerak.

### 7. `ORDER_STATUS_CHANGED`

| | |
|---|---|
| **Emitter** | Har bir status o'tishi: create, cancel (mijoz/do'kon/admin), confirm, assign, accept/reject, pickup, transit, deliver, fail |
| **Receiver** | Barcha ishtirokchilar, har biriga o'z proyeksiyasi bilan |
| **Payload** | `OrderStatusChangedPayload` = `OrderEventPayload` + `fromStatus`, `reason` |
| **Authorization** | Ishtirokchilar |
| **Reconnection** | Buferda |

Maxsus event'lar bilan **birga** chiqadi. Client faqat shuni tinglab ham
holatni to'g'ri ushlab tura oladi.

`PICKED_UP` va `IN_TRANSIT` — `IN_PROGRESS` ichidagi bosqichlar; status
o'zgarmaydi, farq `reason` da.

### 8. `ORDER_TIMER_TICK` / `ORDER_TIMER_EXPIRED`

| | |
|---|---|
| **Emitter** | `OrderExpiryJob` — har 30 soniyada, Redis qulfi ostida |
| **Receiver** | Mijoz + do'kon (`TICK`); `EXPIRED` da adminlar ham |
| **Payload** | `OrderTimerPayload` — `expiresAt`, `remainingSeconds` |
| **Authorization** | Faqat shu buyurtma ishtirokchilari |
| **Reconnection** | `TICK` **buferdan tiklanadi, lekin eskirgan** bo'lishi mumkin — client keyingi tick'da tenglashadi. `EXPIRED` — muhim, tiklanadi |

Vaqtni **server sanaydi**. Telefon soati noto'g'ri qo'yilgan bo'lsa
(keng tarqalgan), do'konchi "2 daqiqa qoldi" deb ko'rgan paytda buyurtma
allaqachon bekor bo'lgan bo'lardi. Client tick'lar orasini o'zi sanaydi
(30 soniyalik sakrash xunuk), lekin har tick'da server qiymatiga
tenglashadi.

Qulf: har bir instance o'z tick'ini yuborsa, client bir necha nusxa
olardi — shuning uchun tick Redis qulfi ichida.

### 9. `BALANCE_CHANGED`

| | |
|---|---|
| **Emitter** | `BalanceService.topUp()`, `adjustBalance()`, `announceCommissions()` |
| **Receiver** | **Faqat egasi** (`store:<id>` yoki `courier:<id>`) + adminlar |
| **Payload** | `BalanceChangedPayload` — `delta` (ishorali), `amount`, `reason`, `isSufficient` |
| **Authorization** | Do'kon boshqa do'kon balansini hech qachon ko'rmaydi |
| **Reconnection** | Buferda |

`reason`: `TOP_UP` / `COMMISSION` / `ADMIN_ADJUSTMENT`.

`isSufficient: false` — do'kon yangi buyurtma qabul qila olmaydi, client
buni darhol ko'rsatadi.

---

## 4. Tranzaksiya qoidasi

> **Event HECH QACHON `$transaction` ichida chiqarilmaydi.**

Tranzaksiya keyin rollback bo'lsa, xabar allaqachon ketgan bo'lardi va
uni qaytarib bo'lmasdi — mijoz "buyurtmangiz bekor qilindi" xabarini
olgan, lekin buyurtma bazada tirik qolgan bo'lardi.

Shuning uchun `BalanceService.deductCommissions()` chaqiruvchining
tranzaksiyasi ichida ishlaydi va event chiqarmaydi — o'rniga o'zgarish
tavsifini qaytaradi, chaqiruvchi commit'dan keyin
`announceCommissions()` ni chaqiradi.

---

## 5. Heartbeat

| | |
|---|---|
| Server PING | har 25 soniyada |
| Client PONG | darhol |
| Server timeout | 60 soniya sukut → `4005` bilan yopiladi |
| Client watchdog | 60 soniya sukut → soketni o'zi yopadi va qayta ulanadi |

Mobil tarmoqlarda TCP soket ochiq ko'rinib, aslida hech narsa
o'tmayotgan holat ("yarim o'lik" ulanish) juda keng tarqalgan —
heartbeat'siz uni aniqlab bo'lmaydi.

---

## 6. Qayta ulanish (reconnection)

### Yopilish kodlari

| Kod | Ma'nosi | Client xatti-harakati |
|---|---|---|
| `4001` | Token yaroqsiz/muddati o'tgan | Qayta ulanadi (min 2s), yangi token bilan |
| `4002` | Auth freym'i kelmadi | Backoff bilan qayta ulanadi |
| `4003` | Foydalanuvchi bloklangan | **Qayta urinmaydi** — `unauthorized` holati |
| `4004` | Sessiya bekor qilindi | Qayta ulanadi (min 2s) |
| `4005` | Heartbeat timeout | Backoff bilan qayta ulanadi |
| `4006` | Protokol xatosi | Backoff bilan qayta ulanadi |
| `4007` | Server o'chmoqda (deploy) | Backoff + jitter |

### Backoff

```
delay = min(1000 × 2^attempt, 30000) + random(0, 30%)
```

Jitter shart: deploy'dan keyin hamma client bir vaqtda urilsa, server
yana yiqiladi.

### Tiklash (replay)

Server oxirgi **500 ta** event'ni buferda saqlaydi (global, `seq` bilan).
Client qayta ulanganda `lastSeq` yuboradi; server:

1. `seq > lastSeq` bo'lganlarini tanlaydi,
2. **shu ulanishning auditoriya kalitlariga mos kelganlarini** filtrlaydi
   (bufer barcha foydalanuvchilar event'larini saqlaydi — bu filtr
   majburiy),
3. `READY` freym'idan **keyin** jo'natadi.

`READY` avval ketadi, chunki client shu freym'ni olmaguncha o'zini
ulangan deb hisoblamaydi va oldin kelgan event'larni tashlab yuborardi.

### To'liq qayta yuklash

Bufer cheklangan — uzoq uzilishdan keyin uni ishonchli deb bo'lmaydi.
Shuning uchun **har qanday qayta ulanishdan keyin** client `onResync()`
orqali to'liq `loadDashboardData()` qiladi. Replay — bu optimizatsiya,
kafolat emas.

Client `seq <= lastSeq` bo'lgan event'ni tashlab yuboradi — tartibsiz
kelgan eski event holatni orqaga surmasligi kerak.

---

## 7. Ma'lum cheklov: gorizontal masshtablash

Ulanishlar **process xotirasida** saqlanadi. API bir nechta nusxada
ishlasa, 1-nusxaga ulangan kuryerga 2-nusxada chiqarilgan event **yetib
bormaydi**.

MVP uchun bu ongli ravishda qabul qilingan (bitta instance).
`WebSocketService.publish()` shu maqsadda **yagona chiqish nuqtasi**
qilib yozilgan — Redis pub/sub qo'shilganda o'zgartirish faqat shu
metodga tegadi.

Xuddi shu narsa replay buferiga ham taalluqli: u ham process xotirasida
va restart'da yo'qoladi (`onResync` shuning uchun ham kerak).
