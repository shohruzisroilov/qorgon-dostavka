/**
 * Dev login — brauzerda Telegram'siz haqiqiy sessiya olish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Muammo nimada
 *
 *  Ilova Telegram Mini App: sessiya `initData` orqali olinadi, uni esa
 *  Telegram bot tokeni bilan imzolaydi. Brauzerda Telegram yo'q, shuning
 *  uchun mini-app mock rejimga tushadi — u backend'ga umuman tegmaydi
 *  va faqat CUSTOMER/STORE_OWNER rollarini biladi. Admin panelini
 *  mock bilan ochib bo'lmaydi.
 *
 *  Bu skript o'sha imzoni O'ZI yasaydi. Dev'da bot tokeni soxta, lekin
 *  MUHIMI: API ham xuddi shu tokenni tekshiradi. Bir xil sir — imzo
 *  to'g'ri chiqadi va API haqiqiy JWT qaytaradi.
 *
 *  FAQAT DEVELOPMENT UCHUN. Production tokeni bilan ishlatilsa, bu
 *  istalgan foydalanuvchi nomidan sessiya yasash imkonini beradi.
 * ══════════════════════════════════════════════════════════════════════
 *
 * Ishlatish:
 *   pnpm dev:login admin
 *   pnpm dev:login superadmin
 *   pnpm dev:login 900000002        # to'g'ridan-to'g'ri telegramId
 */

import { createHmac } from 'node:crypto';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const API = `http://localhost:${process.env.PORT ?? 3000}/api/v1`;

/** Seed yaratadigan foydalanuvchilar (`prisma/seed.ts`). */
const PRESETS = {
  admin: { id: 111222333, first_name: 'Bootstrap', label: 'ADMIN (global)' },
  superadmin: { id: 900000001, first_name: 'SuperAdmin', label: 'SUPER_ADMIN — Test Mahalla' },
  superadmin2: { id: 900000002, first_name: 'SuperAdmin Boshqa', label: 'SUPER_ADMIN — Boshqa Mahalla' },
  store: { id: 905050958, first_name: 'Dokonchi', label: 'STORE_OWNER' },
  customer: { id: 875050958, first_name: 'Alisher', label: 'CUSTOMER' },
};

/**
 * Telegram initData imzosi.
 *
 * Algoritm Telegram hujjatidan: avval bot tokeni "WebAppData" kaliti
 * bilan HMAC qilinadi (sir olinadi), keyin shu sir bilan alifbo
 * tartibida tuzilgan parametrlar imzolanadi. Tartib MUHIM — bitta
 * maydon joyini almashtirsa, hash mos kelmaydi.
 */
function buildInitData(user) {
  const params = {
    user: JSON.stringify(user),
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: 'AAHdevlogin',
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

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

async function main() {
  const arg = process.argv[2];

  if (!arg || arg === '--help') {
    console.log('\nIshlatish:  pnpm dev:login <preset|telegramId>\n');
    console.log('Presetlar:');
    for (const [key, p] of Object.entries(PRESETS)) {
      console.log(`  ${key.padEnd(12)} ${String(p.id).padEnd(11)} ${p.label}`);
    }
    console.log('');
    process.exit(0);
  }

  if (!BOT_TOKEN) {
    fail('TELEGRAM_BOT_TOKEN yo\'q. Skriptni `pnpm dev:login` orqali ishga tushiring\n  (u `--env-file=.env` bilan chaqiradi), yoki root `.env` faylini tekshiring.');
  }

  const preset = PRESETS[arg];
  const telegramId = preset ? preset.id : Number(arg);

  if (!Number.isFinite(telegramId)) {
    fail(`Noma'lum preset: "${arg}". Ro'yxat uchun: pnpm dev:login --help`);
  }

  const user = {
    id: telegramId,
    first_name: preset?.first_name ?? 'Dev',
    username: 'devuser',
    language_code: 'uz',
  };

  let res;
  try {
    res = await fetch(`${API}/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: buildInitData(user) }),
    });
  } catch {
    fail(`API javob bermayapti (${API}).\n  Ishga tushiring:  pnpm --filter @qorgon/api dev`);
  }

  const json = await res.json();

  if (!res.ok) {
    fail(`API rad etdi (${res.status}): ${json.error?.message ?? JSON.stringify(json)}`);
  }

  const session = json.data;
  const roles = session.roles.map((r) => r.role).join(', ');

  console.log(`\n✓ Sessiya olindi`);
  console.log(`  Foydalanuvchi : ${session.user.firstName} (telegramId=${telegramId})`);
  console.log(`  Rollar        : ${roles}`);
  console.log(`  Faol rol      : ${session.activeRole?.role ?? '—'}`);

  console.log(`\n── Brauzerga joylash ──────────────────────────────────────`);
  console.log(`1. http://localhost:5173 ni oching`);
  console.log(`2. DevTools → Console (F12) ga quyidagini joylashtiring:\n`);
  console.log(
    `localStorage.setItem('auth_session', ${JSON.stringify(JSON.stringify(session))}); location.href='/admin'`,
  );
  console.log(
    `\n   (mini-app ekranlari uchun oxirini '/' ga o'zgartiring)\n`,
  );
}

main();
