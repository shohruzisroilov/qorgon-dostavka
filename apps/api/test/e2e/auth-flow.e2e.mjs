/**
 * Auth oqimi uchun end-to-end tekshiruv.
 *
 * Bu vitest testi EMAS — ishlab turgan serverga qarshi ishlaydigan skript.
 * Sabab: u haqiqiy HTTP, haqiqiy Postgres va haqiqiy Redis bilan ishlaydi,
 * ya'ni mock'lar yashira oladigan xatolarni ham ushlaydi (masalan paketlar
 * orasidagi `instanceof` buzilishi — u aynan shu yerda topilgan).
 *
 * Ishga tushirish:
 *   1. podman/docker: postgres + redis
 *   2. pnpm --filter @qorgon/database exec prisma migrate deploy && tsx prisma/seed.ts
 *   3. pnpm --filter @qorgon/api dev
 *   4. node apps/api/test/e2e/auth-flow.e2e.mjs
 *
 * BOT_TOKEN .env dagi TELEGRAM_BOT_TOKEN bilan bir xil bo'lishi SHART —
 * initData imzosi shu token bilan quriladi.
 *
 * Skript idempotent: bir necha marta ishga tushirish mumkin. Faqat
 * /auth/telegram rate limiti (10/min) sababli ketma-ket ishga tushirishlar
 * orasida ~1 daqiqa kutish kerak.
 */

import { createHmac } from 'node:crypto';

const BOT_TOKEN = '123456789:AAExampleBotTokenReplaceWithReal';
const BASE = 'http://localhost:3000/api/v1';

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

const ok = (c) => (c ? '✓' : '✗ FAIL');
let failures = 0;
function check(label, cond, extra = '') {
  if (!cond) failures++;
  console.log(`  ${ok(cond)} ${label}${extra ? ' — ' + extra : ''}`);
}

console.log('\n══ 1. YANGI FOYDALANUVCHI LOGIN ══');
const newUser = { id: 555666777, first_name: 'Yangi', last_name: 'Mijoz', username: 'yangi_mijoz' };
const login = await call('POST', '/auth/telegram', { body: { initData: buildInitData(newUser) } });
check('HTTP 200', login.status === 200, `oldi: ${login.status}`);
const session = login.json?.data;
check('accessToken qaytdi', typeof session?.accessToken === 'string');
check('refreshToken qaytdi', typeof session?.refreshToken === 'string');
check('CUSTOMER roli avtomatik berildi', session?.activeRole?.role === 'CUSTOMER', session?.activeRole?.role);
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
check('roles massivi bor', Array.isArray(me.json?.data?.roles));

console.log('\n══ 4. HUQUQ OSHIRISHGA URINISH (asosiy xavfsizlik testi) ══');
const escalate = await call('GET', '/auth/me', { token: session.accessToken, activeRole: 'ADMIN' });
check('403 qaytdi', escalate.status === 403, `oldi: ${escalate.status}`);
check('kod ROLE_NOT_ASSIGNED', escalate.json?.error?.code === 'ROLE_NOT_ASSIGNED', escalate.json?.error?.code);
const escalate2 = await call('GET', '/auth/me', { token: session.accessToken, activeRole: 'SUPER_ADMIN' });
check('SUPER_ADMIN ham 403', escalate2.status === 403);

console.log('\n══ 5. BUZILGAN TOKEN ══');
const badToken = await call('GET', '/auth/me', { token: session.accessToken.slice(0, -4) + 'XXXX' });
check('401 qaytdi', badToken.status === 401, `oldi: ${badToken.status}`);
check('sir sizmadi', !JSON.stringify(badToken.json).includes('internalDetail'));

console.log('\n══ 6. BOOTSTRAP ADMIN — KO\'P ROLLI ══');
const adminUser = { id: 111222333, first_name: 'Bootstrap', last_name: 'Admin' };
const adminLogin = await call('POST', '/auth/telegram', { body: { initData: buildInitData(adminUser) } });
check('HTTP 200', adminLogin.status === 200, `oldi: ${adminLogin.status}`);
const adminSession = adminLogin.json?.data;
check('2 ta roli bor', adminSession?.roles?.length === 2, `${adminSession?.roles?.length} ta`);
check('ADMIN roli mavjud', adminSession?.roles?.some((r) => r.role === 'ADMIN'));
check('CUSTOMER roli mavjud', adminSession?.roles?.some((r) => r.role === 'CUSTOMER'));
// Faol rol oldingi ishga tushirishdan qolgan bo'lishi mumkin (doimiy almashtirish
// DB'ga yoziladi), shuning uchun uni header orqali aniq tanlaymiz.
const asAdmin = await call('GET', '/auth/me', { token: adminSession.accessToken, activeRole: 'ADMIN' });
check('ADMIN rolida settings:manage bor', asAdmin.json?.data?.permissions?.includes('settings:manage'));
check('ADMIN rolida user:block bor', asAdmin.json?.data?.permissions?.includes('user:block'));

console.log('\n══ 7. ROL ALMASHTIRISH (header orqali) ══');
const asCustomer = await call('GET', '/auth/me', { token: adminSession.accessToken, activeRole: 'CUSTOMER' });
check('HTTP 200', asCustomer.status === 200, `oldi: ${asCustomer.status}`);
check('faol rol CUSTOMER bo\'ldi', asCustomer.json?.data?.activeRole?.role === 'CUSTOMER');
check('endi settings:manage YO\'Q', !asCustomer.json?.data?.permissions?.includes('settings:manage'));
check('endi order:create BOR', asCustomer.json?.data?.permissions?.includes('order:create'));

console.log('\n══ 8. DOIMIY ROL ALMASHTIRISH ══');
const customerRoleId = adminSession.roles.find((r) => r.role === 'CUSTOMER')?.userRoleId;
const switched = await call('POST', '/auth/roles/switch', {
  token: adminSession.accessToken,
  body: { userRoleId: customerRoleId },
});
check('HTTP 200', switched.status === 200, `oldi: ${switched.status}`);
check('CUSTOMER ga o\'tdi', switched.json?.data?.activeRole?.role === 'CUSTOMER');
const meAfter = await call('GET', '/auth/me', { token: adminSession.accessToken });
check('header\'siz ham CUSTOMER', meAfter.json?.data?.activeRole?.role === 'CUSTOMER', meAfter.json?.data?.activeRole?.role);

console.log('\n══ 9. BEGONA userRoleId BILAN ALMASHTIRISH ══');
const stolen = await call('POST', '/auth/roles/switch', {
  token: session.accessToken,
  body: { userRoleId: customerRoleId },
});
check('403 qaytdi', stolen.status === 403, `oldi: ${stolen.status}`);
check('kod ROLE_NOT_ASSIGNED', stolen.json?.error?.code === 'ROLE_NOT_ASSIGNED');

console.log('\n══ 10. REFRESH TOKEN ROTATSIYASI ══');
const r1 = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
check('HTTP 200', r1.status === 200, `oldi: ${r1.status}`);
check('yangi refreshToken berildi', r1.json?.data?.refreshToken !== session.refreshToken);

console.log('\n══ 11. REUSE DETECTION (eski tokenni qayta ishlatish) ══');
const reuse = await call('POST', '/auth/refresh', { body: { refreshToken: session.refreshToken } });
check('401 qaytdi', reuse.status === 401, `oldi: ${reuse.status}`);
check('kod SESSION_REVOKED', reuse.json?.error?.code === 'SESSION_REVOKED', reuse.json?.error?.code);
const afterReuse = await call('POST', '/auth/refresh', { body: { refreshToken: r1.json.data.refreshToken } });
check('yangi token ham bekor qilindi (oila yopildi)', afterReuse.status === 401, `oldi: ${afterReuse.status}`);

console.log('\n══ 12. VALIDATSIYA ══');
const badBody = await call('POST', '/auth/telegram', { body: { initData: '' } });
check('bo\'sh initData → 400', badBody.status === 400, `oldi: ${badBody.status}`);
check('kod VALIDATION_ERROR', badBody.json?.error?.code === 'VALIDATION_ERROR');
const badSwitch = await call('POST', '/auth/roles/switch', {
  token: adminSession.accessToken,
  body: { userRoleId: 'uuid-emas' },
});
check('noto\'g\'ri uuid → 400', badSwitch.status === 400, `oldi: ${badSwitch.status}`);

// Testni qayta ishga tushirish mumkin bo'lishi uchun admin'ning faol rolini
// ADMIN holatiga qaytaramiz.
const adminRoleId = adminSession.roles.find((r) => r.role === 'ADMIN')?.userRoleId;
await call('POST', '/auth/roles/switch', {
  token: adminSession.accessToken,
  body: { userRoleId: adminRoleId },
});

console.log(`\n${'═'.repeat(50)}`);
console.log(failures === 0 ? `✓ BARCHA TEKSHIRUVLAR O'TDI` : `✗ ${failures} ta tekshiruv YIQILDI`);
console.log(`${'═'.repeat(50)}\n`);
process.exit(failures === 0 ? 0 : 1);
