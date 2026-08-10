/**
 * Yorliq jadvallari ma'lumotlar bazasidagi enum'lar bilan mos ekanini
 * tekshiradi.
 *
 * `ORDER_STATUS_LABEL`, `USER_ROLE_STATUS_LABEL` va `ROLE_LABEL` ni
 * TypeScript `Record<Enum, string>` orqali allaqachon to'liq bo'lishga
 * majburlaydi. Lekin `ENTITY_STATUS_LABEL`, `INVITE_STATUS_LABEL` va
 * `BALANCE_TX_LABEL` satr birlashmasiga tayanadi — ular Prisma
 * sxemasidan mustaqil va jimgina eskirib qolishi mumkin.
 *
 * Bu test schema.prisma ni o'qib solishtiradi: yangi enum qiymati
 * qo'shilsa va yorlig'i yozilmasa, test yiqiladi — foydalanuvchi
 * ekranda xom `ORDER_FEE` ko'rishidan oldin.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BALANCE_TX_LABEL,
  ENTITY_STATUS_LABEL,
  INVITE_STATUS_LABEL,
  ORDER_STATUS_LABEL,
  ROLE_LABEL,
  USER_ROLE_STATUS_LABEL,
  balanceTxLabel,
  humanizeKey,
  orderStatusLabel,
} from './labels';

const schema = readFileSync(
  fileURLToPath(new URL('../../database/prisma/schema.prisma', import.meta.url)),
  'utf8',
);

/** `enum X { A B }` bloki ichidagi qiymatlarni oladi. */
function prismaEnum(name: string): string[] {
  const match = schema.match(new RegExp(`enum\\s+${name}\\s*\\{([^}]*)\\}`));
  if (!match?.[1]) throw new Error(`schema.prisma da ${name} enum'i topilmadi`);
  return match[1]
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, '').trim())
    .filter(Boolean);
}

describe('yorliqlar schema.prisma bilan mos', () => {
  const cases: ReadonlyArray<[string, Record<string, string>]> = [
    ['OrderStatus', ORDER_STATUS_LABEL],
    ['UserRoleStatus', USER_ROLE_STATUS_LABEL],
    ['StoreStatus', ENTITY_STATUS_LABEL],
    ['CourierStatus', ENTITY_STATUS_LABEL],
    ['InviteCodeStatus', INVITE_STATUS_LABEL],
    ['BalanceTransactionType', BALANCE_TX_LABEL],
  ];

  it.each(cases)('%s: har bir qiymatning yorlig\'i bor', (enumName, table) => {
    const missing = prismaEnum(enumName).filter((v) => !table[v]);
    expect(missing, `${enumName} da yorliqsiz qiymat`).toEqual([]);
  });

  it('rol nomlari to\'liq', () => {
    const table: Record<string, string> = ROLE_LABEL;
    const missing = prismaEnum('RoleName').filter((r) => !table[r]);
    expect(missing).toEqual([]);
  });
});

describe('yorliqlar xom kalitni ekranga chiqarmaydi', () => {
  it('barcha yorliqlar SCREAMING_SNAKE emas', () => {
    const tables = [
      ORDER_STATUS_LABEL,
      USER_ROLE_STATUS_LABEL,
      ROLE_LABEL,
      ENTITY_STATUS_LABEL,
      INVITE_STATUS_LABEL,
      BALANCE_TX_LABEL,
    ];
    for (const table of tables) {
      for (const [key, label] of Object.entries(table)) {
        expect(label, `${key} yorlig'i xom kalitga o'xshaydi`).not.toMatch(
          /^[A-Z][A-Z0-9_]*$/,
        );
      }
    }
  });

  it('noma\'lum qiymat ham o\'qilishli qaytadi', () => {
    // Backend yangi qiymat qo'shsa va frontend hali yangilanmagan bo'lsa —
    // ekranda xom kalit emas, hech bo'lmasa o'qiladigan matn chiqsin.
    expect(orderStatusLabel('SOME_NEW_STATUS')).toBe('Some new status');
    expect(balanceTxLabel('PARTIAL_CHARGEBACK')).toBe('Partial chargeback');
    expect(humanizeKey('WAITING_FOR_STORE')).toBe('Waiting for store');
  });

  it('ma\'lum qiymat jadvaldan keladi', () => {
    expect(orderStatusLabel('WAITING_FOR_STORE')).toBe('Javob kutilmoqda');
  });

  it('IN_PROGRESS pickedUpAt ga qarab farqlanadi', () => {
    expect(orderStatusLabel('IN_PROGRESS')).toBe("Do'konga ketyapti");
    expect(orderStatusLabel('IN_PROGRESS', null)).toBe("Do'konga ketyapti");
    expect(orderStatusLabel('IN_PROGRESS', new Date())).toBe("Yo'lda");
  });
});
