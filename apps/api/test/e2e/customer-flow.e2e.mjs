/**
 * CUSTOMER oqimi uchun end-to-end tekshiruv.
 *
 * Qamrab oladi: onboarding → do'konlar → buyurtma → status → timer →
 * bekor qilish → tarix, va qamrov izolyatsiyasi.
 *
 * TOZA DB TALAB QILINADI (test do'kon egasini biriktiradi):
 *   pnpm --filter @qorgon/database exec prisma migrate reset --force
 *   pnpm --filter @qorgon/database exec tsx prisma/seed.ts
 *   pnpm --filter @qorgon/api dev
 *   TEST_STORE_ID=... TEST_COURIER_ID=... node apps/api/test/e2e/customer-flow.e2e.mjs
 */

import { createHmac } from 'node:crypto';

const BOT_TOKEN = '123456789:AAExampleBotTokenReplaceWithReal';
const BASE = 'http://localhost:3000/api/v1';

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

async function call(method, path, { body, token, activeRole } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (activeRole) headers['X-Active-Role'] = activeRole;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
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

const STORE_ID = process.env.TEST_STORE_ID;
if (!STORE_ID) {
  console.error('\n✗ TEST_STORE_ID kerak\n');
  process.exit(1);
}

const stamp = Date.now() % 100000000;

// ═══════════════════════════════════════════════════════════════════
console.log('\n══ 1. YANGI MIJOZ — ONBOARDING KERAK ══');
const customer = await login({ id: 800000000 + stamp, first_name: 'Alisher', last_name: 'Test' });
check('CUSTOMER roli berildi', customer.activeRole.role === 'CUSTOMER');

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
const nbs = await call('GET', '/neighborhoods?isActive=true', { token: customer.accessToken });
check('HTTP 200', nbs.status === 200, `oldi: ${nbs.status}`);
check('mahallalar bor', (nbs.json?.data?.length ?? 0) >= 2, `${nbs.json?.data?.length} ta`);
check('meta bor', typeof nbs.json?.meta?.total === 'number');

const testNb = nbs.json.data.find((n) => n.name === 'Test Mahalla');
const otherNb = nbs.json.data.find((n) => n.name === 'Boshqa Mahalla');
check('Test Mahalla topildi', !!testNb);
check('Boshqa Mahalla topildi', !!otherNb);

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
check('mahalla nomi qaytdi', setNb.json?.data?.neighborhoodName === 'Test Mahalla', setNb.json?.data?.neighborhoodName);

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
const shortNote = await call('POST', '/orders', {
  token: relogin.accessToken,
  body: { storeId: STORE_ID, deliveryAddress: 'Navoiy 12', customerNote: 'x' },
});
check('qisqa tavsif → 400', shortNote.status === 400, `oldi: ${shortNote.status}`);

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
check('status PENDING_STORE_CONFIRMATION', o?.status === 'PENDING_STORE_CONFIRMATION', o?.status);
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
check('birinchi yozuv yaratilish', detail.json?.data?.statusHistory?.[0]?.toStatus === 'PENDING_STORE_CONFIRMATION');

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
check('status CANCELLED_BY_CUSTOMER', cancelled.json?.data?.status === 'CANCELLED_BY_CUSTOMER');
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

// Do'kon egasi — invite code orqali biriktiramiz
const sa = await login({ id: 900000001, first_name: 'SuperAdmin' });
const inviteRes = await call('POST', '/invite-codes', {
  token: sa.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID },
});
check('do\'kon egasi uchun kod', inviteRes.status === 201, `oldi: ${inviteRes.status} ${JSON.stringify(inviteRes.json?.error ?? '')}`);

const owner = await login({ id: 830000000 + stamp, first_name: 'Dokonchi' });
const redeemed = await call('POST', '/invite-codes/redeem', {
  token: owner.accessToken,
  body: { code: inviteRes.json.data.code },
});
check('STORE_OWNER roli olindi', redeemed.status === 200, `oldi: ${redeemed.status}`);

const confirmed = await call('POST', `/orders/${order2.json.data.id}/confirm`, {
  token: owner.accessToken,
  activeRole: 'STORE_OWNER',
  body: { subtotalAmount: '45000', deliveryFee: '5000' },
});
check('tasdiqlandi', confirmed.status === 200, `oldi: ${confirmed.status} ${JSON.stringify(confirmed.json?.error ?? '')}`);
check('status CONFIRMED_BY_STORE', confirmed.json?.data?.status === 'CONFIRMED_BY_STORE');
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
