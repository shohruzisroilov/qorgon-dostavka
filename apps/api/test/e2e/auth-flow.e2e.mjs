/**
 * Auth oqimi uchun end-to-end tekshiruv.
 *
 * Bu vitest testi EMAS — ishlab turgan serverga qarshi ishlaydigan skript.
 * Sabab: u haqiqiy HTTP, haqiqiy Postgres va haqiqiy Redis bilan ishlaydi,
 * ya'ni mock'lar yashira oladigan xatolarni ham ushlaydi (masalan paketlar
 * orasidagi `instanceof` buzilishi — u aynan shu yerda topilgan).
 *
 * Ishga tushirish:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 *   pnpm --filter @qorgon/api dev
 *   node --env-file=.env apps/api/test/e2e/auth-flow.e2e.mjs
 *
 * `--env-file=.env` SHART: `initData` imzosi haqiqiy `TELEGRAM_BOT_TOKEN`
 * bilan quriladi. Ilgari bu yerda token QATTIQ YOZILGAN o'rin bosuvchi
 * qiymat edi ("...ReplaceWithReal"), ya'ni skript birinchi qadamdayoq
 * imzo mos kelmasligi sababli yiqilardi.
 *
 * Skript idempotent: bir necha marta ishga tushirish mumkin. Faqat
 * /auth/telegram rate limiti (10/min) sababli ketma-ket ishga tushirishlar
 * orasida ~1 daqiqa kutish kerak.
 */

import { createHmac } from 'node:crypto';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000/api/v1';
const ADMIN_USERNAME = process.env.BOOTSTRAP_ADMIN_USERNAME ?? 'admin';
const ADMIN_PASSWORD = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? 'admin_dev_parol_12345';

if (!BOT_TOKEN) {
  console.error(
    '\n✗ TELEGRAM_BOT_TOKEN yo\'q.\n' +
      '  Skriptni `node --env-file=.env ...` bilan ishga tushiring.\n',
  );
  process.exit(1);
}

function buildInitData(user) {
  const params = {
    user: JSON.stringify(user),
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'AAHtest123',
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
  // `X-Active-Role` ENDI SERVER TOMONIDAN O'QILMAYDI. U bu yerda ataylab
  // qoldirilgan — 4-bo'limda uning e'tiborsiz qolishini tekshiramiz.
  if (activeRole) headers['X-Active-Role'] = activeRole;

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

const ok = (c) => (c ? '✓' : '✗ FAIL');
let failures = 0;
function check(label, cond, extra = '') {
  if (!cond) failures++;
  console.log(`  ${ok(cond)} ${label}${extra ? ' — ' + extra : ''}`);
}

console.log('\n══ 1. YANGI FOYDALANUVCHI LOGIN ══');
// Har ishga tushirishda BOSHQA telegramId: aks holda ikkinchi marta
// ishga tushirilganda user allaqachon boshqa rolga ega bo'lishi mumkin.
const newUser = {
  id: 500000000 + (Date.now() % 90000000),
  first_name: 'Yangi',
  last_name: 'Mijoz',
  username: 'yangi_mijoz',
};
const login = await call('POST', '/auth/telegram', { body: { initData: buildInitData(newUser) } });
check('HTTP 200', login.status === 200, `oldi: ${login.status} ${JSON.stringify(login.json).slice(0, 120)}`);
const session = login.json?.data;
check('accessToken qaytdi', typeof session?.accessToken === 'string');
check('refreshToken qaytdi', typeof session?.refreshToken === 'string');
check('CUSTOMER roli avtomatik berildi', session?.role?.role === 'CUSTOMER', session?.role?.role);
check('javobda YAGONA rol bor (massiv emas)', session?.role !== undefined && session?.roles === undefined);
check('permissions bo\'sh emas', (session?.permissions?.length ?? 0) > 0, `${session?.permissions?.length} ta`);
check('order:create ruxsati bor', session?.permissions?.includes('order:create'));
check('balance:topup ruxsati YO\'Q', !session?.permissions?.includes('balance:topup'));

console.log('\n══ 2. TAKRORIY LOGIN (dublikat user yaratmasligi) ══');
const login2 = await call('POST', '/auth/telegram', { body: { initData: buildInitData(newUser) } });
check('HTTP 200', login2.status === 200);
check('bir xil userId', login2.json?.data?.user?.id === session?.user?.id);

console.log('\n══ 3. GET /auth/me ══');
const me = await call('GET', '/auth/me', { token: session.accessToken });
check('HTTP 200', me.status === 200, `oldi: ${me.status}`);
check('userId mos', me.json?.data?.userId === session?.user?.id);
check('yagona `role` maydoni qaytadi', me.json?.data?.role?.role === 'CUSTOMER');
check('eski `roles` massivi YO\'Q', me.json?.data?.roles === undefined);

console.log('\n══ 4. HUQUQ OSHIRISHGA URINISH (asosiy xavfsizlik testi) ══');
// Ilgari server header'ni o'qib, mos kelmasa 403 berardi. Endi u umuman
// O'QILMAYDI: rol faqat DB'dan olinadi. Ya'ni kutilgan natija — 403 emas,
// balki header'ning HECH QANDAY TA'SIR QILMASLIGI.
const escalate = await call('GET', '/auth/me', { token: session.accessToken, activeRole: 'ADMIN' });
check('HTTP 200 (header e\'tiborsiz qoldi)', escalate.status === 200, `oldi: ${escalate.status}`);
check('rol hamon CUSTOMER', escalate.json?.data?.role?.role === 'CUSTOMER', escalate.json?.data?.role?.role);
check('ADMIN ruxsatlari BERILMADI', !escalate.json?.data?.permissions?.includes('settings:manage'));
check('user:block ham yo\'q', !escalate.json?.data?.permissions?.includes('user:block'));

console.log('\n══ 5. BUZILGAN TOKEN ══');
const badToken = await call('GET', '/auth/me', { token: session.accessToken.slice(0, -4) + 'XXXX' });
check('401 qaytdi', badToken.status === 401, `oldi: ${badToken.status}`);
check('sir sizmadi', !JSON.stringify(badToken.json).includes('internalDetail'));

console.log('\n══ 6. ADMIN — PAROL BILAN KIRISH ══');
// Admin Telegram orqali EMAS, sayt orqali kiradi. Ilgari bu bo'lim
// telegramId=111222333 bilan kirishga urinardi va `BOOTSTRAP_ADMIN_TELEGRAM_ID`
// o'rnatilmagan bo'lsa oddiy mijoz yaratib, keyingi tekshiruvlarni yiqitardi.
const adminLogin = await call('POST', '/auth/login', {
  body: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
});
check('HTTP 200', adminLogin.status === 200, `oldi: ${adminLogin.status}`);
const adminSession = adminLogin.json?.data;
check('roli ADMIN', adminSession?.role?.role === 'ADMIN', adminSession?.role?.role);
check('ADMIN global — mahallaga bog\'lanmagan', adminSession?.role?.neighborhoodId === null);
check('settings:manage bor', adminSession?.permissions?.includes('settings:manage'));
check('user:block bor', adminSession?.permissions?.includes('user:block'));

console.log('\n══ 7. MIJOZ ADMIN ENDPOINT\'IGA KIRA OLMAYDI ══');
const forbidden = await call('GET', '/admin/neighborhoods', { token: session.accessToken });
check('403 qaytdi', forbidden.status === 403, `oldi: ${forbidden.status}`);

console.log('\n══ 8. ROL ALMASHTIRISH ENDPOINT\'I OLIB TASHLANGAN ══');
// Bitta userda bitta rol bo'lgach, almashtiriladigan narsa qolmadi.
const switched = await call('POST', '/auth/roles/switch', {
  token: adminSession.accessToken,
  body: { userRoleId: adminSession.role.userRoleId },
});
check('404 qaytdi', switched.status === 404, `oldi: ${switched.status}`);

console.log('\n══ 9. REFRESH TOKEN ROTATSIYASI ══');
const r1 = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
check('HTTP 200', r1.status === 200, `oldi: ${r1.status}`);
check('yangi refreshToken berildi', r1.json?.data?.refreshToken !== session.refreshToken);
check('javobda yagona rol', r1.json?.data?.role?.role === 'CUSTOMER');

console.log('\n══ 10. REUSE DETECTION (eski tokenni qayta ishlatish) ══');
const reuse = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
check('401 qaytdi', reuse.status === 401, `oldi: ${reuse.status}`);
check('kod SESSION_REVOKED', reuse.json?.error?.code === 'SESSION_REVOKED', reuse.json?.error?.code);
const afterReuse = await call('POST', '/auth/refresh', { body: { refreshToken: r1.json.data.refreshToken } });
check('yangi token ham bekor qilindi (oila yopildi)', afterReuse.status === 401, `oldi: ${afterReuse.status}`);

console.log('\n══ 11. VALIDATSIYA ══');
const badBody = await call('POST', '/auth/telegram', { body: { initData: '' } });
check('bo\'sh initData → 400', badBody.status === 400, `oldi: ${badBody.status}`);
check('kod VALIDATION_ERROR', badBody.json?.error?.code === 'VALIDATION_ERROR');
const badLogin = await call('POST', '/auth/login', {
  body: { username: ADMIN_USERNAME, password: 'butunlay-notogri-parol' },
});
check('noto\'g\'ri parol → 401', badLogin.status === 401, `oldi: ${badLogin.status}`);
check('xabar loginni oshkor qilmaydi', badLogin.json?.error?.message === 'Login yoki parol noto\'g\'ri');

console.log(`\n${'═'.repeat(50)}`);
console.log(failures === 0 ? `✓ BARCHA TEKSHIRUVLAR O'TDI` : `✗ ${failures} ta tekshiruv YIQILDI`);
console.log(`${'═'.repeat(50)}\n`);
process.exit(failures === 0 ? 0 : 1);
