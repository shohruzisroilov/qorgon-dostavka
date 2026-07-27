/**
 * Palitra — CSS'dan tashqarida turadigan iste'molchilar uchun.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  BU FAYL NEGA BOR
 *
 *  `tokens.css` — ranglarning yagona manbasi va deyarli hamma joyda
 *  `var(--brand)` orqali o'qiladi. Lekin bitta iste'molchi CSS o'zgaruvchisini
 *  O'QIY OLMAYDI: antd `ConfigProvider` temasi. U JavaScript obyekti
 *  sifatida, React chizilishidan oldin beriladi.
 *
 *  Ilgari admin shu sababli ranglarni uchinchi marta qo'lda yozardi
 *  (`App.tsx` dagi `antTheme`), admin.css esa to'rtinchi marta. Bitta
 *  rangni o'zgartirish uchun to'rt joyni yangilash kerak edi — va amalda
 *  ular allaqachon bir-biridan uzoqlashgan edi.
 *
 *  Endi JS tomonda bitta shu fayl bor.
 *
 *  ⚠️  Qiymatlar `tokens.css` bilan BIR XIL bo'lishi shart. Birini
 *      o'zgartirsangiz, ikkinchisini ham o'zgartiring — buni tekshiradigan
 *      test `palette.test.ts` da.
 * ══════════════════════════════════════════════════════════════════════
 */

export const palette = {
  /** Aksent matn/ikonka/chegara qorong'i fon ustida. */
  brand: '#1e88e5',
  brandHover: '#1565c0',
  /** Oq matn o'tiradigan to'ldirish (oq bilan 5.75:1). */
  brandSolid: '#1565c0',
  brandSolidHover: '#1976d2',
  brandContrast: '#ffffff',

  ink: '#f8fafc',
  inkMuted: '#94a3b8',
  inkFaint: '#7a8699',

  surface: '#12151e',
  surfaceSunken: '#090a0f',
  surfaceRaised: '#181c28',

  border: '#232838',
  borderStrong: '#343c54',
  /** Interaktiv element chegarasi — fondan 3:1 dan yuqori. */
  borderControl: '#5a6684',

  wait: '#fbbf24',
  go: '#1e88e5',
  done: '#10b981',
  stop: '#ef4444',

  /** Rangli yarim-shaffof fon ustidagi matn uchun. */
  waitInk: '#fbbf24',
  goInk: '#4da3ee',
  doneInk: '#10b981',
  stopInk: '#f56565',
} as const;

/**
 * Shrift oilalari.
 *
 * `fontBody` da atayin veb-shrift YO'Q: asosiy matn tizim shriftida
 * ketadi va tarmoqdan 0 bayt so'raydi. Mahalla internetida bu sezilarli.
 * Faqat `fontDisplay` (Manrope) yuklanadi — ikkala ilovaning
 * `index.html` ida.
 */
export const fonts = {
  display:
    "'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  body:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif",
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
} as const;
