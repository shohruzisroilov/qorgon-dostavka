/**
 * `palette.ts` va `tokens.css` bir-biridan uzoqlashmasligini tekshiradi.
 *
 * Bu test aynan shu loyihada sodir bo'lgan xatoni ushlab qoladi: ranglar
 * bir vaqtning o'zida `tokens.css`, `admin.css` va `App.tsx` da qo'lda
 * yozilgan edi va ular jimgina bir-biridan farq qila boshlagan edi.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fonts, palette, radius } from './palette';

const css = readFileSync(
  fileURLToPath(new URL('./tokens.css', import.meta.url)),
  'utf8',
);

/** `:root { ... }` ichidan bitta o'zgaruvchining qiymatini oladi. */
function cssVar(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  const value = match?.[1];
  if (!value) throw new Error(`tokens.css da --${name} topilmadi`);
  return value.trim();
}

describe('palette.ts ↔ tokens.css', () => {
  const colorPairs: ReadonlyArray<[keyof typeof palette, string]> = [
    ['brand', 'brand'],
    ['brandHover', 'brand-hover'],
    ['brandSolid', 'brand-solid'],
    ['brandContrast', 'brand-contrast'],
    ['ink', 'ink'],
    ['inkMuted', 'ink-muted'],
    ['inkFaint', 'ink-faint'],
    ['surface', 'surface'],
    ['surfaceSunken', 'surface-sunken'],
    ['surfaceRaised', 'surface-raised'],
    ['border', 'border'],
    ['borderStrong', 'border-strong'],
    ['borderControl', 'border-control'],
    ['wait', 'wait'],
    ['go', 'go'],
    ['done', 'done'],
    ['stop', 'stop'],
    ['waitInk', 'wait-ink'],
    ['goInk', 'go-ink'],
    ['doneInk', 'done-ink'],
    ['stopInk', 'stop-ink'],
  ];

  it.each(colorPairs)('palette.%s === --%s', (jsKey, cssName) => {
    expect(palette[jsKey].toLowerCase()).toBe(cssVar(cssName).toLowerCase());
  });

  it('brandSolidHover tokens.css bilan mos', () => {
    expect(palette.brandSolidHover.toLowerCase()).toBe(
      cssVar('brand-solid-hover').toLowerCase(),
    );
  });

  it('shrift oilalari mos', () => {
    // CSS tirnoq turini erkin qo'yadi — solishtirishdan oldin bir xillaymiz.
    const norm = (s: string) => s.replace(/["']/g, '').replace(/\s+/g, ' ').trim();
    expect(norm(fonts.display)).toBe(norm(cssVar('font-display')));
    expect(norm(fonts.body)).toBe(norm(cssVar('font-body')));
  });

  it('radius qiymatlari mos', () => {
    expect(`${radius.sm}px`).toBe(cssVar('radius-sm'));
    expect(`${radius.md}px`).toBe(cssVar('radius-md'));
    expect(`${radius.lg}px`).toBe(cssVar('radius-lg'));
  });
});

/**
 * Kontrast — tokenlar "chiroyli" bo'lishi yetarli emas, ular o'qilishi
 * ham kerak. Bu testlar WCAG 2.1 AA chegaralarini qo'riqlaydi.
 */
describe('WCAG kontrast', () => {
  type Rgb = readonly [number, number, number];

  const srgb = (hex: string): Rgb => {
    const h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  };

  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };

  const luminance = (hex: string) => {
    const [r, g, b] = srgb(hex);
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };

  const contrast = (a: string, b: string) => {
    const la = luminance(a);
    const lb = luminance(b);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  };

  /** Yarim-shaffof rangni qattiq fon ustiga qo'yadi. */
  const over = (hex: string, alpha: number, bg: string) => {
    const f = srgb(hex);
    const b = srgb(bg);
    const mix = (i: 0 | 1 | 2) => Math.round(f[i] * alpha + b[i] * (1 - alpha));
    return `#${([0, 1, 2] as const)
      .map((i) => mix(i).toString(16).padStart(2, '0'))
      .join('')}`;
  };

  it('asosiy matn --surface ustida >= 4.5:1', () => {
    expect(contrast(palette.ink, palette.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('ikkilamchi matn --surface ustida >= 4.5:1', () => {
    expect(contrast(palette.inkMuted, palette.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('--ink-faint ikkala fon ustida ham >= 4.5:1', () => {
    expect(contrast(palette.inkFaint, palette.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.inkFaint, palette.surfaceSunken)).toBeGreaterThanOrEqual(4.5);
  });

  it('primary tugma matni to\'ldirish ustida >= 4.5:1', () => {
    expect(contrast(palette.brandContrast, palette.brandSolid)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.brandContrast, palette.brandSolidHover)).toBeGreaterThanOrEqual(4.5);
  });

  it('ghost tugma matni --surface ustida >= 4.5:1', () => {
    expect(contrast(palette.brand, palette.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it('badge matni o\'z rangli foni ustida >= 4.5:1', () => {
    const cases: ReadonlyArray<[string, string, number]> = [
      [palette.waitInk, palette.wait, 0.14],
      [palette.goInk, palette.go, 0.16],
      [palette.doneInk, palette.done, 0.14],
      [palette.stopInk, palette.stop, 0.14],
    ];
    for (const [ink, tint, alpha] of cases) {
      const bg = over(tint, alpha, palette.surface);
      expect(contrast(ink, bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('interaktiv chegara --surface ustida >= 3:1 (WCAG 1.4.11)', () => {
    expect(contrast(palette.borderControl, palette.surface)).toBeGreaterThanOrEqual(3);
  });
});
