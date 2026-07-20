/**
 * Invite Codes moduli uchun end-to-end tekshiruv.
 *
 * Eng muhim testi — §7 PARALLEL REDEEM POYGASI: bir xil kodni bir vaqtda
 * yuborgan N ta so'rovdan AYNAN BITTASI muvaffaqiyat qozonishi kerak
 * (biznes qoida #9). Bu mock bilan tekshirib bo'lmaydi — haqiqiy Postgres
 * qulflari kerak.
 *
 * TOZA DB TALAB QILINADI: test do'kon va kuryerni egallaydi, shuning uchun
 * qayta ishga tushirishdan oldin DB tiklanishi kerak.
 *
 * Ishga tushirish:
 *   1. podman: postgres + redis
 *   2. pnpm --filter @qorgon/database exec prisma migrate reset --force
 *   3. pnpm --filter @qorgon/database exec tsx prisma/seed.ts
 *   4. pnpm --filter @qorgon/api dev
 *   5. TEST_STORE_ID=... TEST_COURIER_ID=... node apps/api/test/e2e/invite-code.e2e.mjs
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

// ── Sessiyalar ──────────────────────────────────────────────────────
console.log('\n══ 0. TAYYORGARLIK ══');
const superAdmin = await login({ id: 900000001, first_name: 'SuperAdmin', last_name: 'Test' });
const otherSuperAdmin = await login({ id: 900000002, first_name: 'SuperAdmin', last_name: 'Boshqa' });
// Har ishga tushirishda yangi foydalanuvchilar — rol biriktirish takrorlanmasin.
const stamp = Date.now() % 100000000;
const shopkeeper = await login({ id: 700000000 + stamp, first_name: 'Dokonchi' });
const outsider = await login({ id: 710000000 + stamp, first_name: 'Begona' });

check('SUPER_ADMIN roli faol', superAdmin.activeRole.role === 'SUPER_ADMIN', superAdmin.activeRole.role);
check('SUPER_ADMIN mahallaga bog\'langan', !!superAdmin.activeRole.neighborhoodId);
check('yangi user CUSTOMER', shopkeeper.activeRole.role === 'CUSTOMER');

const NB_A = superAdmin.activeRole.neighborhoodId;
const NB_B = otherSuperAdmin.activeRole.neighborhoodId;
check('ikki mahalla har xil', NB_A !== NB_B);

// Do'kon va kuryer id'larini olish uchun — hozircha Stores moduli yo'q,
// shuning uchun invite-code ro'yxatidan emas, to'g'ridan-to'g'ri env orqali.
const STORE_ID = process.env.TEST_STORE_ID;
const COURIER_ID = process.env.TEST_COURIER_ID;
if (!STORE_ID || !COURIER_ID) {
  console.error('\n✗ TEST_STORE_ID va TEST_COURIER_ID kerak (seed chiqishidan oling)\n');
  process.exit(1);
}

// ── 1. Ruxsatlar ────────────────────────────────────────────────────
console.log('\n══ 1. RUXSAT TEKSHIRUVI ══');
const asCustomer = await call('POST', '/invite-codes', {
  token: shopkeeper.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID },
});
check('CUSTOMER kod yarata olmaydi → 403', asCustomer.status === 403, `oldi: ${asCustomer.status}`);
check('kod INSUFFICIENT_PERMISSION', asCustomer.json?.error?.code === 'INSUFFICIENT_PERMISSION', asCustomer.json?.error?.code);

// ── 2. Mahalla izolyatsiyasi ────────────────────────────────────────
console.log('\n══ 2. MAHALLA IZOLYATSIYASI ══');
const crossNeighborhood = await call('POST', '/invite-codes', {
  token: otherSuperAdmin.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID },
});
check('boshqa mahalla SUPER_ADMIN → 403', crossNeighborhood.status === 403, `oldi: ${crossNeighborhood.status}`);
check('kod OUT_OF_SCOPE', crossNeighborhood.json?.error?.code === 'OUT_OF_SCOPE', crossNeighborhood.json?.error?.code);

// ── 3. Validatsiya (XOR) ────────────────────────────────────────────
console.log('\n══ 3. XOR VALIDATSIYASI ══');
const bothIds = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID, courierId: COURIER_ID },
});
check('storeId+courierId birga → 400', bothIds.status === 400, `oldi: ${bothIds.status}`);

const noId = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'STORE_OWNER' },
});
check('storeId yo\'q → 400', noId.status === 400, `oldi: ${noId.status}`);

const wrongPair = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'COURIER', storeId: STORE_ID },
});
check('type=COURIER + storeId → 400', wrongPair.status === 400, `oldi: ${wrongPair.status}`);

const pastExpiry = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID, expiresAt: '2020-01-01T00:00:00Z' },
});
check('o\'tmishdagi expiresAt → 400', pastExpiry.status === 400, `oldi: ${pastExpiry.status}`);

// ── 4. Kod yaratish ─────────────────────────────────────────────────
console.log('\n══ 4. KOD YARATISH ══');
const created = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID },
});
check('HTTP 201', created.status === 201, `oldi: ${created.status} ${JSON.stringify(created.json?.error ?? '')}`);
const codeDto = created.json?.data;
check('kod 8 belgi', codeDto?.code?.length === 8, codeDto?.code);
check('chalkash belgi yo\'q (0,1,I,O,L)', !/[01ILO]/.test(codeDto?.code ?? 'X'), codeDto?.code);
check('status PENDING', codeDto?.status === 'PENDING');
check('mahalla nomi to\'ldirilgan', !!codeDto?.neighborhoodName, codeDto?.neighborhoodName);
check('deepLink startapp bilan', codeDto?.deepLink?.includes(`startapp=${codeDto.code}`));

// ── 5. Ro'yxat va qamrov ────────────────────────────────────────────
console.log('\n══ 5. RO\'YXAT ══');
const list = await call('GET', '/invite-codes?limit=5&sort=createdAt:desc', {
  token: superAdmin.accessToken,
});
check('HTTP 200', list.status === 200, `oldi: ${list.status}`);
check('meta bor', typeof list.json?.meta?.total === 'number', JSON.stringify(list.json?.meta));
check('limit hurmat qilindi', (list.json?.data?.length ?? 99) <= 5);

const otherList = await call('GET', '/invite-codes', { token: otherSuperAdmin.accessToken });
const leaked = otherList.json?.data?.some((c) => c.id === codeDto.id);
check('boshqa mahalla SUPER_ADMIN ko\'rmaydi', !leaked);

const badSort = await call('GET', '/invite-codes?sort=code:asc', { token: superAdmin.accessToken });
check('oq ro\'yxatdan tashqari sort → 400', badSort.status === 400, `oldi: ${badSort.status}`);

const bigLimit = await call('GET', '/invite-codes?limit=5000', { token: superAdmin.accessToken });
check('limit>100 → 400', bigLimit.status === 400, `oldi: ${bigLimit.status}`);

// ── 6. Normallashtirish ─────────────────────────────────────────────
console.log('\n══ 6. KOD NORMALLASHTIRISH ══');
const messy = ` ${codeDto.code.toLowerCase().slice(0, 4)}-${codeDto.code.toLowerCase().slice(4)} `;
const normalized = await call('POST', '/invite-codes/redeem', {
  token: outsider.accessToken,
  body: { code: messy },
});
check('kichik harf + chiziqcha qabul qilindi', normalized.status === 200, `oldi: ${normalized.status} ${JSON.stringify(normalized.json?.error ?? '')}`);
check('STORE_OWNER roli berildi', normalized.json?.data?.role === 'STORE_OWNER', normalized.json?.data?.role);
check('do\'kon biriktirildi', normalized.json?.data?.storeId === STORE_ID);
check('mahalla maqsaddan olindi', normalized.json?.data?.neighborhoodId === NB_A);

// ── 7. Bir martalik (biznes qoida #9) ───────────────────────────────
console.log('\n══ 7. BIR MARTALIK ══');
const secondUse = await call('POST', '/invite-codes/redeem', {
  token: shopkeeper.accessToken,
  body: { code: codeDto.code },
});
check('ikkinchi marta → 409', secondUse.status === 409, `oldi: ${secondUse.status}`);
check('kod INVITE_CODE_ALREADY_USED', secondUse.json?.error?.code === 'INVITE_CODE_ALREADY_USED', secondUse.json?.error?.code);

// ── 8. Rol darhol kuchga kiradi (cache invalidatsiya) ───────────────
console.log('\n══ 8. ROL DARHOL KUCHGA KIRADI ══');
const meAfter = await call('GET', '/auth/me', { token: outsider.accessToken });
const hasStoreOwner = meAfter.json?.data?.roles?.some((r) => r.role === 'STORE_OWNER');
check('yangi rol /auth/me da darhol ko\'rindi', hasStoreOwner, JSON.stringify(meAfter.json?.data?.roles?.map((r) => r.role)));

const asStoreOwner = await call('GET', '/auth/me', {
  token: outsider.accessToken,
  activeRole: 'STORE_OWNER',
});
check('STORE_OWNER roliga o\'ta oladi', asStoreOwner.status === 200, `oldi: ${asStoreOwner.status}`);
check('store:manage:own ruxsati bor', asStoreOwner.json?.data?.permissions?.includes('store:manage:own'));
check('storeId auth kontekstida', asStoreOwner.json?.data?.activeRole?.storeId === STORE_ID);

// ── 9. Do'kon allaqachon egallangan ─────────────────────────────────
console.log('\n══ 9. TAKRORIY KOD YARATISH ══');
const dupCode = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'STORE_OWNER', storeId: STORE_ID },
});
check('egallangan do\'konga kod → 409', dupCode.status === 409, `oldi: ${dupCode.status}`);
check('kod STORE_ALREADY_CLAIMED', dupCode.json?.error?.code === 'STORE_ALREADY_CLAIMED', dupCode.json?.error?.code);

// ── 10. Yaroqsiz kod ────────────────────────────────────────────────
console.log('\n══ 10. YAROQSIZ KOD ══');
const nonexistent = await call('POST', '/invite-codes/redeem', {
  token: shopkeeper.accessToken,
  body: { code: 'ZZZZ9999' },
});
check('mavjud bo\'lmagan kod → 400', nonexistent.status === 400, `oldi: ${nonexistent.status}`);
check('kod INVITE_CODE_INVALID', nonexistent.json?.error?.code === 'INVITE_CODE_INVALID', nonexistent.json?.error?.code);

const badFormat = await call('POST', '/invite-codes/redeem', {
  token: shopkeeper.accessToken,
  body: { code: 'abc' },
});
check('noto\'g\'ri format → 400', badFormat.status === 400, `oldi: ${badFormat.status}`);

// ── 11. Bekor qilish ────────────────────────────────────────────────
console.log('\n══ 11. BEKOR QILISH ══');
const courierCode = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'COURIER', courierId: COURIER_ID },
});
check('kuryer kodi yaratildi', courierCode.status === 201, `oldi: ${courierCode.status}`);

const revoked = await call('POST', `/invite-codes/${courierCode.json.data.id}/revoke`, {
  token: superAdmin.accessToken,
  body: { reason: 'test' },
});
check('bekor qilindi', revoked.status === 200, `oldi: ${revoked.status}`);
check('status REVOKED', revoked.json?.data?.status === 'REVOKED', revoked.json?.data?.status);

const useRevoked = await call('POST', '/invite-codes/redeem', {
  token: shopkeeper.accessToken,
  body: { code: courierCode.json.data.code },
});
check('bekor qilingan kod → 409', useRevoked.status === 409, `oldi: ${useRevoked.status}`);
check('kod INVITE_CODE_REVOKED', useRevoked.json?.error?.code === 'INVITE_CODE_REVOKED', useRevoked.json?.error?.code);

const revokeUsed = await call('POST', `/invite-codes/${codeDto.id}/revoke`, {
  token: superAdmin.accessToken,
});
check('ishlatilgan kodni bekor qilib bo\'lmaydi → 409', revokeUsed.status === 409, `oldi: ${revokeUsed.status}`);

// ── 12. PARALLEL REDEEM POYGASI ─────────────────────────────────────
// Modulning eng muhim kafolati (biznes qoida #9). Mock bilan tekshirib
// bo'lmaydi — haqiqiy Postgres qator qulflari kerak.
console.log('\n══ 12. PARALLEL REDEEM POYGASI ══');

// Yangi kuryer kodi (avvalgisi bekor qilingan).
const raceCode = await call('POST', '/invite-codes', {
  token: superAdmin.accessToken,
  body: { type: 'COURIER', courierId: COURIER_ID },
});
check('poyga uchun kod yaratildi', raceCode.status === 201, `oldi: ${raceCode.status}`);

// 6 ta HAR XIL foydalanuvchi bir xil kodni BIR VAQTDA yuboradi.
// Har xil user bo'lishi muhim: bir xil user bo'lsa, ROLE_ALREADY_ASSIGNED
// tekshiruvi poygani yashirib qo'yardi.
const racers = await Promise.all(
  Array.from({ length: 4 }, (_, i) =>
    login({ id: 720000000 + stamp + i, first_name: `Poyga${i}` }),
  ),
);

const results = await Promise.all(
  racers.map((r) =>
    call('POST', '/invite-codes/redeem', {
      token: r.accessToken,
      body: { code: raceCode.json.data.code },
    }),
  ),
);

const winners = results.filter((r) => r.status === 200);
const losers = results.filter((r) => r.status !== 200);

check('AYNAN BITTA g\'olib', winners.length === 1, `${winners.length} ta g'olib`);
check('qolganlari rad etildi', losers.length === 3, `${losers.length} ta rad`);
check(
  'yutqazganlar 409 oldi',
  losers.every((r) => r.status === 409),
  losers.map((r) => r.status).join(','),
);
check(
  'yutqazganlarda 500 yo\'q',
  !losers.some((r) => r.status >= 500),
  losers.map((r) => `${r.status}:${r.json?.error?.code}`).join(' '),
);

// DB'da haqiqatan bitta UserRole yaratilganini tasdiqlash uchun —
// g'olibning roli COURIER va courierId to'g'ri bo'lishi kerak.
check('g\'olib COURIER roli oldi', winners[0]?.json?.data?.role === 'COURIER', winners[0]?.json?.data?.role);
check('g\'olibga kuryer biriktirildi', winners[0]?.json?.data?.courierId === COURIER_ID);

// Poygadan keyin kod holati
const afterRace = await call('GET', `/invite-codes/${raceCode.json.data.id}`, {
  token: superAdmin.accessToken,
});
check('kod USED holatida', afterRace.json?.data?.status === 'USED', afterRace.json?.data?.status);
check('usedByUserId to\'ldirilgan', !!afterRace.json?.data?.usedByUserId);

console.log(`\n${'═'.repeat(52)}`);
console.log(failures === 0 ? `✓ BARCHA TEKSHIRUVLAR O'TDI` : `✗ ${failures} ta tekshiruv YIQILDI`);
console.log(`${'═'.repeat(52)}\n`);
process.exit(failures === 0 ? 0 : 1);
