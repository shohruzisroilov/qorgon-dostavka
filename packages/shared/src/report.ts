/**
 * Hisobot va eksport uchun sof funksiyalar.
 *
 * `format.ts` — bitta qiymatni ko'rsatish uchun (summa, telefon).
 * Bu fayl esa BUTUN JADVAL darajasida: davrni tavsiflash, CSV yasash,
 * qidiruv. Brauzerga bog'liq hech narsa yo'q — shuning uchun sinash
 * mumkin va server tomonda ham ishlaydi.
 */

/** Hisobot davri. `null` — chegara qo'yilmagan. */
export interface ReportPeriod {
  from: string | null;
  to: string | null;
}

/**
 * Sana + vaqt: `02.08.2026 14:30`.
 *
 * `toLocaleString('uz-UZ')` ataylab ISHLATILMAYDI — brauzerda `uz-UZ`
 * ma'lumotlari bo'lmasa u jimgina `en-US` ga tushib ketadi va sana
 * `8/2/2026` bo'lib chiqadi. Admin buni `8-fevral` deb o'qishi mumkin.
 * Bu format esa har qanday brauzerda bir xil.
 */
export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return '';

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}` +
    ` ${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * Davrni odam o'qiydigan matnga aylantiradi.
 *
 * Panelda "hozirgi holat" kartalari bilan "davr bo'yicha" jadvallar
 * yonma-yon turadi. Davr yozilmasa, admin ikkalasini bir xil deb
 * o'qiydi — masalan "top do'kon" ni bugungi holat deb tushunadi.
 */
export function describePeriod(period: ReportPeriod | null | undefined): string {
  if (!period || (!period.from && !period.to)) return 'Butun davr';

  if (period.from && period.to) {
    return `${formatDateTime(period.from)} — ${formatDateTime(period.to)}`;
  }
  if (period.from) return `${formatDateTime(period.from)} dan boshlab`;

  return `${formatDateTime(period.to)} gacha`;
}

/**
 * Davomiylik: `7` → `7 daqiqa`, `95` → `1 soat 35 daqiqa`.
 *
 * `null` — o'lchash uchun ma'lumot yetarli emas (masalan do'kon
 * tasdiqlash vaqti yozilmagan). Bunda `0 daqiqa` KO'RSATILMAYDI: nol
 * "juda tez" degan yolg'on taassurot qoldirardi.
 *
 * Bir daqiqadan kam qiymat `< 1 daqiqa` bo'lib chiqadi — `0.3 daqiqa`
 * odam o'qiydigan o'lchov emas.
 */
export function formatMinutes(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (value < 1) return '< 1 daqiqa';

  const totalMinutes = Math.round(value);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `${minutes} daqiqa`;
  if (minutes === 0) return `${hours} soat`;

  return `${hours} soat ${minutes} daqiqa`;
}

/**
 * Jadvalni CSV matniga o'giradi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega qo'lda, kutubxonasiz
 *
 *  Kerak bo'lgan narsa — qo'shtirnoq, ajratgich va qator ko'chishini
 *  ekranlash, xolos. Buning uchun paket qo'shish ortiqcha.
 *
 *  Ajratgich sifatida NUQTALI VERGUL: O'zbekistonda Excel odatda
 *  ruscha mintaqa sozlamasi bilan ishlaydi va oddiy vergulli faylni
 *  bitta ustunga tiqib qo'yadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function toCsv(headers: string[], rows: (string | number | null)[][]): string {
  const escape = (cell: string | number | null | undefined): string => {
    const text = cell === null || cell === undefined ? '' : String(cell);
    return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  return [headers, ...rows].map((row) => row.map(escape).join(';')).join('\r\n');
}

/**
 * Telefon raqamini CSV katakchasi uchun tayyorlaydi.
 *
 * Excel `+998901234567` ni SON deb o'qiydi va `9,98901E+11` qilib
 * ko'rsatadi — ya'ni eksport qilingan raqamlar yaroqsiz bo'lib qoladi.
 * `="..."` shakli uni matn sifatida ushlab turadi.
 */
export function csvPhoneCell(phone: string | null | undefined): string {
  return phone ? `="${phone}"` : '';
}

/** Qidiruv: registrga va chetki bo'shliqlarga e'tibor bermaydi. */
export function matchesSearch(
  haystack: (string | null | undefined)[],
  needle: string,
): boolean {
  const query = needle.trim().toLowerCase();
  if (!query) return true;

  return haystack.some((value) => (value ?? '').toLowerCase().includes(query));
}
