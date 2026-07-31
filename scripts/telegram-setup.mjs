/**
 * Telegram webhook'ini o'rnatadi (va joriy holatini ko'rsatadi).
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu skript kerak bo'lib qoldi
 *
 *  Webhook ilgari qo'lda, brauzerdan `setWebhook` chaqirib o'rnatilardi.
 *  Bunday o'rnatishda `allowed_updates` berilmaydi va Telegram
 *  STANDART ro'yxatni qo'llaydi — unda `my_chat_member` YO'Q.
 *
 *  Aynan `my_chat_member` esa "foydalanuvchi botni bloklab qo'ydi"
 *  degan xabarni yetkazadi. Usiz biz blokni faqat push yuborib,
 *  403 olganimizdan keyin bilamiz — ya'ni buyurtma allaqachon
 *  yo'qolgandan keyin.
 *
 *  Shuning uchun webhook o'rnatish endi kodda yozilgan va
 *  takrorlanadigan qadam.
 * ══════════════════════════════════════════════════════════════════════
 *
 * Ishlatish:
 *   node --env-file=.env scripts/telegram-setup.mjs           # holatni ko'rsatadi
 *   node --env-file=.env scripts/telegram-setup.mjs --apply   # o'rnatadi
 *
 * Kerakli env: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, API_PUBLIC_URL
 */

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET;
const PUBLIC_URL = process.env.API_PUBLIC_URL;

/**
 * Bizga KERAKLI update turlari.
 *
 * Ro'yxat ochiq berilgani uchun bu yerga yozilmagan hech narsa kelmaydi —
 * yangi tur kerak bo'lsa shu yerga qo'shiladi.
 */
const ALLOWED_UPDATES = [
  // `/start` — foydalanuvchi botni ochdi.
  'message',
  // Bot bloklandi / blokdan chiqarildi. Standart ro'yxatda YO'Q.
  'my_chat_member',
];

if (!BOT_TOKEN) {
  console.error('TELEGRAM_BOT_TOKEN yo\'q. `--env-file=.env` bilan ishga tushiring.');
  process.exit(1);
}

const api = (method) => `https://api.telegram.org/bot${BOT_TOKEN}/${method}`;

async function call(method, payload) {
  const res = await fetch(api(method), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  return res.json();
}

async function showInfo() {
  const info = await call('getWebhookInfo');
  const r = info.result ?? {};

  console.log('\n── Joriy webhook holati ──────────────────────────────');
  console.log(`  URL:                ${r.url || '(o\'rnatilmagan)'}`);
  console.log(`  Kutilayotgan:       ${r.pending_update_count ?? 0}`);
  console.log(`  allowed_updates:    ${r.allowed_updates?.join(', ') || '(standart)'}`);
  if (r.last_error_message) {
    console.log(`  Oxirgi xato:        ${r.last_error_message}`);
  }

  // Eng muhim tekshiruv: blok aniqlash ishlaydimi?
  const hasMembership = r.allowed_updates?.includes('my_chat_member');
  if (!hasMembership) {
    console.log(
      '\n  ⚠️  `my_chat_member` so\'ralmagan — bot bloklanganini Telegram bizga\n' +
        '      XABAR QILMAYDI. Tuzatish uchun: --apply bilan qayta ishga tushiring.',
    );
  } else {
    console.log('\n  ✅ Blok aniqlash yoqilgan (`my_chat_member`).');
  }
  console.log('');
}

async function apply() {
  if (!SECRET) {
    console.error('TELEGRAM_WEBHOOK_SECRET yo\'q — sirsiz webhook o\'rnatilmaydi.');
    process.exit(1);
  }
  if (!PUBLIC_URL) {
    console.error('API_PUBLIC_URL yo\'q (masalan https://api.qorgondastavka.uz).');
    process.exit(1);
  }

  const url = `${PUBLIC_URL.replace(/\/$/, '')}/api/v1/telegram/webhook`;

  const result = await call('setWebhook', {
    url,
    secret_token: SECRET,
    allowed_updates: ALLOWED_UPDATES,
    // Server uzoq o'chib turgan bo'lsa, eskirgan navbatni tashlaymiz —
    // aks holda ishga tushishi bilan minglab eski `/start` qayta ishlanadi.
    drop_pending_updates: true,
  });

  if (!result.ok) {
    console.error(`setWebhook muvaffaqiyatsiz: ${result.description}`);
    process.exit(1);
  }

  console.log(`✅ Webhook o'rnatildi: ${url}`);
  await showInfo();
}

if (process.argv.includes('--apply')) {
  await apply();
} else {
  await showInfo();
  console.log('O\'rnatish uchun: node --env-file=.env scripts/telegram-setup.mjs --apply\n');
}
