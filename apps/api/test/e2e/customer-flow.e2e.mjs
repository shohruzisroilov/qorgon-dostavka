/**
 * CUSTOMER oqimi uchun end-to-end tekshiruv.
 *
 * Qamrab oladi: onboarding → do'konlar → buyurtma → status → timer →
 * bekor qilish → tarix, va qamrov izolyatsiyasi.
 *
 * Skript o'z fixture'larini O'ZI yaratadi: bootstrap ADMIN bilan kirib,
 * mahalla, super admin va do'konni tayyorlaydi. Ilgari u qo'lda berilgan
 * `TEST_STORE_ID` va telegramId=900000001 li tayyor super admin mavjud
 * deb hisoblardi — ikkalasi ham seed'da yo'q, ya'ni skriptni ishga
 * tushirib bo'lmasdi.
 *
 * Ishga tushirish:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 *   pnpm --filter @qorgon/api dev
 *   node --env-file=.env apps/api/test/e2e/customer-flow.e2e.mjs
 */

import { createHmac } from 'node:crypto';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000/api/v1';
const ADMIN_USERNAME = process.env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin';
const ADMIN_PASSWORD = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? 'admin_dev_parol_12345';

if (!BOT_TOKEN) {
  console.error('\n✗ TELEGRAM_BOT_TOKEN yo\'q. `node --env-file=.env ...` bilan ishga tushiring.\n');
  process.exit(1);
}

function buildInitData(user) {
  const params = {
    user: JSON.stringify(user),
    auth_date: String(Math.floor(Date.now() / 1000)),
  };
  const checkString = Object.entries(params)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const hash = createHmac('sha256', secret).update(checkString).digest('hex');
  const sp = new URLSearchParams(params);
  sp.set('hash', hash);
  return sp.toString();
}

async function call(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + path, {
    method,
    headers,
    // `body` kaliti butunlay TUSHIRILADI (undefined qilib qo'yilmaydi):
    // GET so'rovida tana bo'lishi mumkin emas va linter uni to'g'ri
    // belgilaydi. Natija bir xil, niyat esa ochiq ko'rinadi.
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

async function login(user) {
  const r = await call('POST', '/auth/telegram', { body: { initData: buildInitData(user) } });
  if (r.status !== 200) throw new Error(`Login yiqildi (${r.status}): ${JSON.stringify(r.json)}`);
  return r.json.data;
}

let failures = 0;
function check(label, cond, extra = '') {
  if (!cond) failures++;
  console.log(`  ${cond ? '✓' : '✗ FAIL'} ${label}${extra ? ' — ' + extra : ''}`);
}

const stamp = Date.now() % 100000000;

// ── Fixture'lar: mahalla, super admin, do'kon ───────────────────────
async function passwordLogin(username, password) {
  const r = await call('POST', '/auth/login', { body: { username, password } });
  if (r.status !== 200) throw new Error(`Login yiqildi (${r.status}): ${JSON.stringify(r.json)}`);
  return r.json.data;
}

const admin = await passwordLogin(ADMIN_USERNAME, ADMIN_PASSWORD);

const nbRes = await call('POST', '/admin/neighborhoods', {
  token: admin.accessToken,
  body: { name: `E2E-Mijoz-${stamp}` },
});
if (nbRes.status !== 201) throw new Error(`Mahalla yaratilmadi: ${JSON.stringify(nbRes.json)}`);
const NEIGHBORHOOD_ID = nbRes.json.data.id;
const NEIGHBORHOOD_NAME = nbRes.json.data.name;

// Ikkinchi mahalla — qamrov izolyatsiyasini tekshirish uchun (mijoz
// boshqa mahalla do'koniga buyurtma bera olmasligi kerak).
const otherNbRes = await call('POST', '/admin/neighborhoods', {
  token: admin.accessToken,
  body: { name: `E2E-Boshqa-${stamp}` },
});
if (otherNbRes.status !== 201) throw new Error(`Mahalla-B yaratilmadi: ${JSON.stringify(otherNbRes.json)}`);
const OTHER_NEIGHBORHOOD_ID = otherNbRes.json.data.id;

const saUsername = `e2e.mijoz.sa.${stamp}`;
const saPassword = 'e2e_parol_12345678';
const saRes = await call('POST', '/admin/super-admins', {
  token: admin.accessToken,
  body: {
    mode: 'new',
    neighborhoodId: NEIGHBORHOOD_ID,
    username: saUsername,
    password: saPassword,
    firstName: 'SA-Mijoz',
  },
});
if (saRes.status !== 201 && saRes.status !== 200) {
  throw new Error(`Super admin yaratilmadi: ${JSON.stringify(saRes.json)}`);
}

const storeRes = await call('POST', '/admin/stores', {
  token: admin.accessToken,
  body: { name: `E2E Do'kon ${stamp}`, neighborhoodId: NEIGHBORHOOD_ID },
});
if (storeRes.status !== 201 && storeRes.status !== 200) {
  throw new Error(`Do'kon yaratilmadi: ${JSON.stringify(storeRes.json)}`);
}
const STORE_ID = storeRes.json.data.id;

/*
  Mijoz do'konni FAQAT `status=ACTIVE` VA `isOpen=true` bo'lganda ko'radi.
  Ikkalasi turli odamning ishi:

    `status`  — ADMIN ruxsati ("bu do'kon ishlashi mumkinmi")
    `isOpen`  — do'konchining O'Z smenasi ("hozir qabul qilyapmanmi")

  Shuning uchun bu yerda to'liq zanjir quriladi: admin do'konni
  faollashtiradi → invite kod orqali egasi biriktiriladi → egasining
  balansi to'ldiriladi (smenani yoqish uchun balans chegarasi bor) →
  egasi smenani ochadi.
*/
const activateRes = await call('POST', `/admin/stores/${STORE_ID}/status`, {
  token: admin.accessToken,
  body: { status: 'ACTIVE' },
});
if (activateRes.status !== 200) {
  throw new Error(`Do'kon faollashmadi: ${JSON.stringify(activateRes.json)}`);
}

// Do'kon egasi — invite kod orqali.
const saSession = await passwordLogin(saUsername, saPassword);
const ownerInvite = await call('POST', '/invite-codes', {
  token: saSession.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID },
});
if (ownerInvite.status !== 201) {
  throw new Error(`Do'kon egasi kodi yaratilmadi: ${JSON.stringify(ownerInvite.json)}`);
}

const storeOwner = await login({ id: 830000000 + stamp, first_name: 'Dokonchi' });
const ownerRedeem = await call('POST', '/invite-codes/redeem', {
  token: storeOwner.accessToken,
  body: { code: ownerInvite.json.data.code },
});
if (ownerRedeem.status !== 200) {
  throw new Error(`Do'kon egasi biriktirilmadi: ${JSON.stringify(ownerRedeem.json)}`);
}

// Balansni to'ldiramiz — busiz smenani yoqib bo'lmaydi.
const topUp = await call('POST', `/balances/${STORE_ID}/adjust`, {
  token: admin.accessToken,
  body: { amount: '100000', type: 'ADMIN_ADJUSTMENT', direction: 'CREDIT', note: 'e2e' },
});
if (topUp.status !== 200) throw new Error(`Balans to'ldirilmadi: ${JSON.stringify(topUp.json)}`);

// Egasi qayta kiradi (roli almashgan) va smenani ochadi.
const ownerSession = await login({ id: 830000000 + stamp, first_name: 'Dokonchi' });
const openRes = await call('POST', '/stores/me/open', { token: ownerSession.accessToken });
if (openRes.status !== 200) throw new Error(`Do'kon ochilmadi: ${JSON.stringify(openRes.json)}`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 1. YANGI MIJOZ — ONBOARDING KERAK ══');
const customer = await login({ id: 800000000 + stamp, first_name: 'Alisher', last_name: 'Test' });
check('CUSTOMER roli berildi', customer.role.role === 'CUSTOMER', customer.role.role);

let me = await call('GET', '/users/me', { token: customer.accessToken });
check('HTTP 200', me.status === 200, `oldi: ${me.status}`);
check('isProfileComplete = false', me.json?.data?.isProfileComplete === false);
check('ism Telegram\'dan keldi', me.json?.data?.firstName === 'Alisher', me.json?.data?.firstName);
check('telefon bo\'sh', me.json?.data?.phoneNumber === null);
check('mahalla bo\'sh', me.json?.data?.neighborhoodId === null);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 2. ONBOARDING TUGALLANMAGAN — CHEKLOVLAR ══');
const storesBefore = await call('GET', '/stores', { token: customer.accessToken });
check('do\'konlar ko\'rinmaydi → 403', storesBefore.status === 403, `oldi: ${storesBefore.status}`);
check('kod OUT_OF_SCOPE', storesBefore.json?.error?.code === 'OUT_OF_SCOPE', storesBefore.json?.error?.code);

const orderBefore = await call('POST', '/orders', {
  token: customer.accessToken,
  body: { storeId: STORE_ID, deliveryAddress: 'Navoiy 12', customerNote: '2 kg olma' },
});
check('buyurtma bera olmaydi → 403', orderBefore.status === 403, `oldi: ${orderBefore.status}`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 3. MAHALLALAR RO\'YXATI (onboarding 3-qadam) ══');
// Qidiruv AYNAN shu ishga tushirish tamg'asi bo'yicha: ro'yxat
// sahifalanadi va bazada mahalla ko'payib ketganda umumiy "E2E-"
// prefiksi ham birinchi sahifaga sig'may qolardi.
const nbs = await call('GET', `/neighborhoods?isActive=true&search=${stamp}`, {
  token: customer.accessToken,
});
check('HTTP 200', nbs.status === 200, `oldi: ${nbs.status}`);
check('mahallalar bor', (nbs.json?.data?.length ?? 0) >= 2, `${nbs.json?.data?.length} ta`);
check('meta bor', typeof nbs.json?.meta?.total === 'number');

// Nom bo'yicha emas, ID bo'yicha: nomlar seed'dan emas, shu skript
// yaratgan fixture'lardan keladi.
const testNb = nbs.json.data.find((n) => n.id === NEIGHBORHOOD_ID);
const otherNb = nbs.json.data.find((n) => n.id === OTHER_NEIGHBORHOOD_ID);
check('o\'z mahallasi ro\'yxatda', !!testNb, NEIGHBORHOOD_NAME);
check('ikkinchi mahalla ro\'yxatda', !!otherNb);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 4. ONBOARDING SUBMIT ══');
const badPhone = await call('PATCH', '/users/me', {
  token: customer.accessToken,
  body: { phoneNumber: '12345' },
});
check('noto\'g\'ri telefon → 400', badPhone.status === 400, `oldi: ${badPhone.status}`);

const messyPhone = await call('PATCH', '/users/me', {
  token: customer.accessToken,
  body: { phoneNumber: `+998 90 ${String(1000000 + (stamp % 9000000)).slice(0, 3)}-45-67`.replace(/\s/g, ' ') },
});
check('formatli telefon normallashtirildi', messyPhone.status === 200, `oldi: ${messyPhone.status} ${JSON.stringify(messyPhone.json?.error ?? '')}`);
check('telefon +998 bilan saqlandi', messyPhone.json?.data?.phoneNumber?.startsWith('+998'), messyPhone.json?.data?.phoneNumber);

const setNb = await call('PATCH', '/users/me', {
  token: customer.accessToken,
  body: { neighborhoodId: testNb.id, firstName: 'Alisher', lastName: 'Isroilov' },
});
check('mahalla saqlandi', setNb.status === 200, `oldi: ${setNb.status}`);
check('isProfileComplete = true', setNb.json?.data?.isProfileComplete === true);
check('mahalla nomi qaytdi', setNb.json?.data?.neighborhoodName === NEIGHBORHOOD_NAME, setNb.json?.data?.neighborhoodName);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 5. QAYTA KIRISHDA ONBOARDING SO\'RALMAYDI (talab #2) ══');
const relogin = await login({ id: 800000000 + stamp, first_name: 'Alisher', last_name: 'Test' });
const meAgain = await call('GET', '/users/me', { token: relogin.accessToken });
check('isProfileComplete hali true', meAgain.json?.data?.isProfileComplete === true);
check('telefon saqlanib qoldi', !!meAgain.json?.data?.phoneNumber);
check('mahalla saqlanib qoldi', meAgain.json?.data?.neighborhoodId === testNb.id);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 6. DO\'KONLAR — O\'Z MAHALLASI ══');
const stores = await call('GET', '/stores', { token: relogin.accessToken });
check('HTTP 200', stores.status === 200, `oldi: ${stores.status}`);
check('do\'kon(lar) ko\'rindi', (stores.json?.data?.length ?? 0) >= 1, `${stores.json?.data?.length} ta`);
check('hammasi o\'z mahallasida', stores.json?.data?.every((s) => s.neighborhoodId === testNb.id));
check('hammasi ACTIVE', stores.json?.data?.every((s) => s.status === 'ACTIVE'));
check('telefon raqami bor (qo\'ng\'iroq uchun)', stores.json?.data?.[0]?.phoneNumber !== undefined);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 7. BUYURTMA YARATISH ══');
// `customerNote` ATAYLAB ixtiyoriy va uzunlik chegarasi yo'q:
// bu katalogli do'kon emas, mijoz nima olishini telefonda kelishadi
// (qarang: `createOrderSchema` izohi). Ilgari bu yerda "qisqa tavsif
// → 400" tekshiruvi bor edi — u eskirgan qoidani tekshirar va
// yo'l-yo'lakay ortiqcha buyurtma yaratib, keyingi tekshiruvni
// "faol buyurtma bor" xatosi bilan yiqitardi.
const shortAddr = await call('POST', '/orders', {
  token: relogin.accessToken,
  body: { storeId: STORE_ID, deliveryAddress: 'a', customerNote: '2 kg olma' },
});
check('qisqa manzil → 400', shortAddr.status === 400, `oldi: ${shortAddr.status}`);

const order = await call('POST', '/orders', {
  token: relogin.accessToken,
  body: {
    storeId: STORE_ID,
    deliveryAddress: 'Navoiy ko\'chasi 12, 3-xonadon',
    customerNote: '2 kg olma, 1 non, 1 l sut',
  },
});
check('HTTP 201', order.status === 201, `oldi: ${order.status} ${JSON.stringify(order.json?.error ?? '')}`);
const o = order.json?.data;
check('6 xonali kod', /^\d{6}$/.test(o?.orderCode ?? ''), o?.orderCode);
check('kod 0 bilan boshlanmaydi', !o?.orderCode?.startsWith('0'), o?.orderCode);
check('status WAITING_FOR_STORE', o?.status === 'WAITING_FOR_STORE', o?.status);
check('expiresAt to\'ldirilgan (timer)', !!o?.expiresAt, o?.expiresAt);
check('summa 0 (do\'konchi belgilaydi)', o?.subtotalAmount === '0');
check('do\'kon nomi bor', !!o?.storeName);
check('mahalla auth\'dan olindi', o?.neighborhoodId === testNb.id);

const expiresIn = new Date(o.expiresAt) - new Date(o.createdAt);
check('timer ~10 daqiqa', expiresIn >= 9 * 60000 && expiresIn <= 11 * 60000, `${Math.round(expiresIn / 60000)} daq`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 8. BITTA FAOL BUYURTMA CHEKLOVI ══');
const second = await call('POST', '/orders', {
  token: relogin.accessToken,
  body: { storeId: STORE_ID, deliveryAddress: 'Navoiy 13', customerNote: '1 kg guruch' },
});
check('ikkinchi faol buyurtma → 409', second.status === 409, `oldi: ${second.status}`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 9. BUYURTMA STATUSI ══');
const detail = await call('GET', `/orders/${o.id}`, { token: relogin.accessToken });
check('HTTP 200', detail.status === 200, `oldi: ${detail.status}`);
check('statusHistory bor', (detail.json?.data?.statusHistory?.length ?? 0) >= 1);
// Birinchi yozuv — YARATILISH (`NEW`). Buyurtmaning o'zi darhol
// `WAITING_FOR_STORE` ga o'tadi, lekin tarixda ikkala qadam ham qoladi.
check('birinchi yozuv yaratilish', detail.json?.data?.statusHistory?.[0]?.toStatus === 'NEW', detail.json?.data?.statusHistory?.[0]?.toStatus);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 10. IDOR HIMOYASI ══');
const stranger = await login({ id: 810000000 + stamp, first_name: 'Begona' });
const steal = await call('GET', `/orders/${o.id}`, { token: stranger.accessToken });
check('begona buyurtmani ko\'ra olmaydi → 404', steal.status === 404, `oldi: ${steal.status}`);

const strangerList = await call('GET', '/orders', { token: stranger.accessToken });
check('begona ro\'yxatida yo\'q', !strangerList.json?.data?.some((x) => x.id === o.id));

const stealCancel = await call('POST', `/orders/${o.id}/cancel`, { token: stranger.accessToken });
check('begona bekor qila olmaydi → 404', stealCancel.status === 404, `oldi: ${stealCancel.status}`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 11. BOSHQA MAHALLA DO\'KONIGA BUYURTMA ══');
const otherCustomer = await login({ id: 820000000 + stamp, first_name: 'Boshqa' });
await call('PATCH', '/users/me', {
  token: otherCustomer.accessToken,
  body: { phoneNumber: `+99890${String(2000000 + (stamp % 7000000)).slice(0, 7)}`, neighborhoodId: otherNb.id },
});
const crossOrder = await call('POST', '/orders', {
  token: otherCustomer.accessToken,
  body: { storeId: STORE_ID, deliveryAddress: 'Boshqa mahalla 5', customerNote: '1 kg olma' },
});
check('boshqa mahalla do\'koniga → 403', crossOrder.status === 403, `oldi: ${crossOrder.status}`);
check('kod OUT_OF_SCOPE', crossOrder.json?.error?.code === 'OUT_OF_SCOPE', crossOrder.json?.error?.code);

const crossStores = await call('GET', '/stores', { token: otherCustomer.accessToken });
check('boshqa mahallada do\'kon yo\'q (empty state)', crossStores.json?.data?.length === 0, `${crossStores.json?.data?.length} ta`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 12. BEKOR QILISH ══');
const cancelled = await call('POST', `/orders/${o.id}/cancel`, {
  token: relogin.accessToken,
  body: { reason: 'Fikrimdan qaytdim' },
});
check('bekor qilindi', cancelled.status === 200, `oldi: ${cancelled.status}`);
check('status CANCELLED', cancelled.json?.data?.status === 'CANCELLED', cancelled.json?.data?.status);
check('timer to\'xtadi (expiresAt null)', cancelled.json?.data?.expiresAt === null);

const cancelTwice = await call('POST', `/orders/${o.id}/cancel`, { token: relogin.accessToken });
check('ikkinchi marta bekor → 409', cancelTwice.status === 409, `oldi: ${cancelTwice.status}`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 13. TARIX ══');
const history = await call('GET', '/orders?limit=10', { token: relogin.accessToken });
check('tarix ko\'rinadi', history.json?.data?.some((x) => x.id === o.id));

const activeOnly = await call('GET', '/orders?active=true', { token: relogin.accessToken });
check('faol filtr bekor qilinganini chiqarmaydi', !activeOnly.json?.data?.some((x) => x.id === o.id));

const badSort = await call('GET', '/orders?sort=orderCode:asc', { token: relogin.accessToken });
check('oq ro\'yxatdan tashqari sort → 400', badSort.status === 400, `oldi: ${badSort.status}`);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 14. DO\'KONCHI TASDIQLASHI (narx belgilash) ══');
const order2 = await call('POST', '/orders', {
  token: relogin.accessToken,
  body: { storeId: STORE_ID, deliveryAddress: 'Navoiy 12', customerNote: '3 kg kartoshka' },
});
check('yangi buyurtma yaratildi', order2.status === 201, `oldi: ${order2.status}`);

// Do'kon egasi tayyorgarlik bosqichida biriktirilgan.
const owner = ownerSession;
check('do\'kon egasi STORE_OWNER', owner.role.role === 'STORE_OWNER', owner.role.role);

const confirmed = await call('POST', `/orders/${order2.json.data.id}/confirm`, {
  token: owner.accessToken,
  body: { subtotalAmount: '45000', deliveryFee: '5000' },
});
check('tasdiqlandi', confirmed.status === 200, `oldi: ${confirmed.status} ${JSON.stringify(confirmed.json?.error ?? '')}`);
check('status STORE_ACCEPTED', confirmed.json?.data?.status === 'STORE_ACCEPTED', confirmed.json?.data?.status);
check('summa yozildi', confirmed.json?.data?.subtotalAmount === '45000', confirmed.json?.data?.subtotalAmount);
check('total = subtotal + fee', confirmed.json?.data?.totalAmount === '50000', confirmed.json?.data?.totalAmount);
check('timer to\'xtadi', confirmed.json?.data?.expiresAt === null);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 15. TASDIQLANGANDAN KEYIN MIJOZ BEKOR QILA OLMAYDI ══');
const lateCancel = await call('POST', `/orders/${order2.json.data.id}/cancel`, {
  token: relogin.accessToken,
});
check('kech bekor qilish → 409', lateCancel.status === 409, `oldi: ${lateCancel.status}`);
check('kod INVALID_ORDER_TRANSITION', lateCancel.json?.error?.code === 'INVALID_ORDER_TRANSITION', lateCancel.json?.error?.code);

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 16. SOZLAMALAR ══');
const settings = await call('GET', '/settings/public', { token: relogin.accessToken });
check('ochiq sozlamalar', settings.status === 200, `oldi: ${settings.status}`);
check('timeout qiymati bor', settings.json?.data?.orderConfirmTimeoutMinutes === '10', settings.json?.data?.orderConfirmTimeoutMinutes);

console.log(`\n${'═'.repeat(52)}`);
console.log(failures === 0 ? `✓ BARCHA TEKSHIRUVLAR O'TDI` : `✗ ${failures} ta tekshiruv YIQILDI`);
console.log(`${'═'.repeat(52)}\n`);
process.exit(failures === 0 ? 0 : 1);
