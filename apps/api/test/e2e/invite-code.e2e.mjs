/**
 * Invite Codes moduli uchun end-to-end tekshiruv.
 *
 * Eng muhim testi — §7 PARALLEL REDEEM POYGASI: bir xil kodni bir vaqtda
 * yuborgan N ta so'rovdan AYNAN BITTASI muvaffaqiyat qozonishi kerak
 * (biznes qoida #9). Bu mock bilan tekshirib bo'lmaydi — haqiqiy Postgres
 * qulflari kerak.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Skript o'z fixture'larini O'ZI yaratadi
 *
 *  Ilgari u tayyor ikkita super admin (telegramId 900000001/900000002) va
 *  qo'lda berilgan `TEST_STORE_ID` / `TEST_COURIER_ID` mavjud deb
 *  hisoblardi. Seed esa faqat bootstrap ADMIN yaratadi — ya'ni skriptni
 *  ishga tushirib bo'lmasdi.
 *
 *  Endi u bootstrap ADMIN bilan kirib, kerakli mahalla, super admin,
 *  do'kon va kuryerni o'zi yaratadi. Nomlar vaqt tamg'asi bilan, shuning
 *  uchun qayta ishga tushirish DB'ni tiklashni talab qilmaydi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * Ishga tushirish:
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 *   pnpm --filter @qorgon/api dev
 *   node --env-file=.env apps/api/test/e2e/invite-code.e2e.mjs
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

// ── Fixture'larni yaratish ──────────────────────────────────────────
console.log('\n══ 0. TAYYORGARLIK ══');

const stamp = Date.now() % 100000000;

/** Parol bilan kirish (admin va super adminlar shu yo'ldan kiradi). */
async function passwordLogin(username, password) {
  const r = await call('POST', '/auth/login', { body: { username, password } });
  if (r.status !== 200) throw new Error(`Login yiqildi (${r.status}): ${JSON.stringify(r.json)}`);
  return r.json.data;
}

const admin = await passwordLogin(ADMIN_USERNAME, ADMIN_PASSWORD);
check('bootstrap ADMIN kirdi', admin.role.role === 'ADMIN', admin.role.role);

/** Mahalla yaratadi va id'sini qaytaradi. */
async function createNeighborhood(name) {
  const r = await call('POST', '/admin/neighborhoods', { token: admin.accessToken, body: { name } });
  if (r.status !== 201) throw new Error(`Mahalla yaratilmadi (${r.status}): ${JSON.stringify(r.json)}`);
  return r.json.data.id;
}

const NB_A = await createNeighborhood(`E2E-A-${stamp}`);
const NB_B = await createNeighborhood(`E2E-B-${stamp}`);
check('ikki mahalla yaratildi', NB_A && NB_B && NB_A !== NB_B);

/** Super admin yaratadi va uning sessiyasini qaytaradi. */
async function createSuperAdmin(suffix, neighborhoodId) {
  const username = `e2e.sa.${suffix}.${stamp}`;
  const password = 'e2e_parol_12345678';
  const r = await call('POST', '/admin/super-admins', {
    token: admin.accessToken,
    body: { mode: 'new', neighborhoodId, username, password, firstName: `SA-${suffix}` },
  });
  if (r.status !== 201 && r.status !== 200) {
    throw new Error(`Super admin yaratilmadi (${r.status}): ${JSON.stringify(r.json)}`);
  }
  return passwordLogin(username, password);
}

const superAdmin = await createSuperAdmin('a', NB_A);
const otherSuperAdmin = await createSuperAdmin('b', NB_B);

check('SUPER_ADMIN roli faol', superAdmin.role.role === 'SUPER_ADMIN', superAdmin.role.role);
check('SUPER_ADMIN o\'z mahallasiga bog\'langan', superAdmin.role.neighborhoodId === NB_A);
check('ikkinchi SUPER_ADMIN boshqa mahallada', otherSuperAdmin.role.neighborhoodId === NB_B);

// Do'kon va kuryer — A mahallasida, ADMIN tomonidan.
const storeRes = await call('POST', '/admin/stores', {
  token: admin.accessToken,
  body: { name: `E2E Do'kon ${stamp}`, neighborhoodId: NB_A },
});
if (storeRes.status !== 201 && storeRes.status !== 200) {
  throw new Error(`Do'kon yaratilmadi (${storeRes.status}): ${JSON.stringify(storeRes.json)}`);
}
const STORE_ID = storeRes.json.data.id;

const courierRes = await call('POST', '/admin/couriers', {
  token: admin.accessToken,
  body: { fullName: `E2E Kuryer ${stamp}`, neighborhoodId: NB_A },
});
if (courierRes.status !== 201 && courierRes.status !== 200) {
  throw new Error(`Kuryer yaratilmadi (${courierRes.status}): ${JSON.stringify(courierRes.json)}`);
}
const COURIER_ID = courierRes.json.data.id;

check('do\'kon va kuryer yaratildi', !!STORE_ID && !!COURIER_ID);

// Telegram orqali kiradigan oddiy mijozlar.
const shopkeeper = await login({ id: 700000000 + stamp, first_name: 'Dokonchi' });
const outsider = await login({ id: 710000000 + stamp, first_name: 'Begona' });
check('yangi user CUSTOMER', shopkeeper.role.role === 'CUSTOMER', shopkeeper.role.role);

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
// Yagona rol modeli: kod ishlatilgach CUSTOMER roli STORE_OWNER ga
// ALMASHADI (qo'shilmaydi).
check('rol STORE_OWNER ga almashdi', meAfter.json?.data?.role?.role === 'STORE_OWNER',
  meAfter.json?.data?.role?.role);

const asStoreOwner = await call('GET', '/auth/me', {
  token: outsider.accessToken,
});
check('STORE_OWNER roliga o\'ta oladi', asStoreOwner.status === 200, `oldi: ${asStoreOwner.status}`);
check('store:manage:own ruxsati bor', asStoreOwner.json?.data?.permissions?.includes('store:manage:own'));
check('storeId auth kontekstida', asStoreOwner.json?.data?.role?.storeId === STORE_ID);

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
