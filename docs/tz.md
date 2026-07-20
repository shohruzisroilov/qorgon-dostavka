# Qo'rg'on Dostavka — Texnik topshiriq

> Mahalla darajasidagi yetkazib berish xizmati. Telegram Mini App
> (mijoz, kuryer, do'konchi) + veb admin panel (admin, super admin).

---

## 1. Asosiy g'oya

Bu **katalogli do'kon emas**. Ilova mahsulot ro'yxatini, savatni yoki
onlayn to'lovni boshqarmaydi.

Ilovaning yagona vazifasi — **aloqani boshlash va kuzatish**:

1. Mijoz do'konga zayavka yuboradi
2. Do'kon zayavkani ko'radi va mijozga qo'ng'iroq qiladi
3. Nima kerakligi va summa **telefonda** kelishiladi
4. Do'kon kuryer topadi, kuryer yetkazadi

Pul ilova orqali o'tmaydi. To'lov tizimi yo'q.

---

## 2. Rollar

| Rol | Qayerda | Kirish | Nima qiladi |
|---|---|---|---|
| **Mijoz** | Mini App | Telegram | Zayavka yuboradi |
| **Do'konchi** | Mini App | Telegram | Zayavkani qabul qiladi, kuryer biriktiradi |
| **Kuryer** | Mini App | Telegram | Buyurtmani yetkazadi |
| **Super admin** | `admin.<domen>` | Login + parol | Bitta mahallani boshqaradi |
| **Admin** | `admin.<domen>` | Login + parol | Butun tizimni boshqaradi |

Bitta odam bir nechta Mini App roliga ega bo'lishi mumkin (masalan
mijoz + kuryer) va ular orasida almashadi.

Admin va super admin esa **alohida saytdan** kiradi. Ularda Telegram
hisobi bo'lishi shart emas. Mini App rollari parol bilan kira olmaydi
va aksincha — bu ikki dunyo ataylab ajratilgan.

Hisoblarni **faqat admin yaratadi** (super adminlar uchun, login va
parol bilan). Ochiq ro'yxatdan o'tish yo'q. Birinchi adminni seed
yaratadi.

### Admin
- Barcha huquqlar
- Mahallalar yaratadi
- **Super admin tayinlaydi** va huquqini oladi
- Butun tizim statistikasi

### Super admin — bitta mahalla doirasida
- O'z mahallasiga **do'kon qo'shadi**, tahrirlaydi, bloklaydi
- **Kuryer qo'shadi**, tahrirlaydi, bloklaydi
- Do'kon va kuryerlarga **taklif kodi** yaratadi (ular shu kod bilan ro'yxatdan o'tadi)
- **Balansni to'ldiradi** (naqd pulni qo'lda olib, ilovaga yozadi)
- **Tasdiqlash timerini** belgilaydi (necha daqiqa)
- **Har bir buyurtmadan yechiladigan summani** belgilaydi
- Buyurtmalarni ko'radi va kerak bo'lsa bekor qiladi

Super admin **faqat o'z mahallasini** ko'radi. Boshqa mahalla
ma'lumotlari unga umuman ko'rinmaydi.

---

## 3. Mijoz oqimi

### Birinchi kirish (onboarding)
Faqat bir marta so'raladi:
- Ism
- Telefon raqami
- Mahalla

Keyingi kirishlarda so'ralmaydi. Profil orqali o'zgartirish mumkin.

### Zayavka berish
1. Mijozga **o'z mahallasidagi** do'konlar ko'rinadi (faqat ish boshlaganlari)
2. Do'konni tanlaydi
3. Yetkazish manzilini yozadi
4. Zayavka yuboradi → **timer boshlanadi**

Timer davomiyligini super admin belgilaydi.

### Timerdan keyin
- Do'kon **qabul qilsa** → timer o'chadi, do'konchi mijozga qo'ng'iroq qiladi
- Do'kon **rad etsa** → buyurtma bekor bo'ladi
- **Vaqt tugasa** → buyurtma avtomatik bekor bo'ladi

Mijoz buyurtma holatini real vaqtda kuzatib turadi.

---

## 4. Do'konchi oqimi

### Ish boshlash / tugatish
- "Ishni boshlash" tugmasi bosilmaguncha do'kon **mijozlarga ko'rinmaydi**
- **Balansda pul bo'lmasa ishni boshlay olmaydi**
- "Ishni tugatish" — yangi zayavka kelmaydi

### Zayavkani qabul qilish
1. Yangi zayavka keladi (bildirishnoma + timer)
2. Do'konchi **mijozning telefon raqamini** ko'radi
3. Qo'ng'iroq qiladi, nima kerakligini va summani kelishadi
4. "Qabul qilish" tugmasini bosadi
5. **Kuryer topadi** va buyurtmani unga biriktiradi

---

## 5. Kuryer oqimi

### Ish boshlash / tugatish
- "Ishni boshlash" bosilmaguncha unga buyurtma biriktirilmaydi
- **Balansda pul bo'lmasa ishni boshlay olmaydi**

### Buyurtma
1. Taklif keladi → qabul qiladi yoki rad etadi
2. Do'kondan oladi → yo'lga chiqadi → yetkazadi
3. Mijoz va do'kon telefoni ko'rinadi

---

## 6. Balans

To'lov tizimi **yo'q**. Oqim to'liq qo'lda:

1. Do'konchi yoki kuryer super adminga **naqd pul beradi**
2. Super admin bu summani ilovaga **yozib qo'yadi**
3. Balans oshadi

Har bir tugallangan buyurtma uchun balansdan **qat'iy summa** yechiladi.
Summani super admin belgilaydi (do'kon va kuryer uchun alohida).

Balans belgilangan chegaradan pastga tushsa — **ishni boshlay olmaydi**.

---

## 7. Buyurtma

Har bir buyurtmada **uniq kod** bo'ladi (6 xonali, mijozga ko'rsatiladi).

### Holatlar
```
Yangi → Do'kon kutmoqda → Do'kon qabul qildi → Kuryer qidirilmoqda
      → Kuryer biriktirildi → Yo'lda → Yetkazildi
                                     ↘ Bekor qilindi
```

---

## 8. Texnologiyalar

| Qatlam | Texnologiya |
|---|---|
| Mini App (`apps/mini-app`) | React 19, TypeScript, Vite |
| Admin sayti (`apps/admin`) | React 19, TypeScript, Vite |
| Backend (`apps/api`) | Node.js 22, Fastify 5, TypeScript |
| Baza | PostgreSQL 16 + Prisma |
| Kesh / sessiya | Redis 7 |
| Real vaqt | WebSocket |
| Auth — Mini App | Telegram initData → JWT |
| Auth — Admin sayti | Login + parol (scrypt) → JWT |
| Monorepo | pnpm workspace + Turborepo |

Ikkala frontend alohida konteyner sifatida joylashtiriladi. Domenni
old tarafdagi reverse proxy ajratadi:

```
<domen>        → web        (mini-app)
admin.<domen>  → admin-web  (boshqaruv)
```

---

## 9. Muhim qoidalar

**Xavfsizlik**
- Rol brauzerda emas, **tokenda** saqlanadi. Client tekshiruvi faqat ko'rinish uchun
- Super admin so'rovlari **har doim** o'z mahallasi bilan cheklanadi.
  Qamrov `auth` dan olinadi, so'rov tanasidan emas
- Mijoz telefoni faqat shu buyurtma do'koniga va kuryeriga ko'rinadi
- Parollar scrypt bilan xeshlanadi; "login yo'q" va "parol xato"
  bir xil javob beradi
- Parol o'zgarganda barcha sessiyalar bekor qilinadi

**Pul**
- Barcha summalar `Decimal`, hech qachon `float` emas
- Balans o'zgarishi tranzaksiya ichida va audit jurnaliga yoziladi

**Ishonchlilik**
- Buyurtma holati markazlashgan holat mashinasi orqali o'zgaradi
- Timer serverda hisoblanadi, brauzerda emas
