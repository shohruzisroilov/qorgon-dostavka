import { describe, it, expect } from 'vitest';
import { parseSort, toPrismaPagination, buildPaginationMeta } from '../src/shared/utils/pagination';
import { AppError } from '../src/shared/errors/app-error';

const ALLOWED = ['createdAt', 'expiresAt', 'usedAt'] as const;
const FALLBACK = { field: 'createdAt', direction: 'desc' } as const;

describe('parseSort — oq ro\'yxat himoyasi', () => {
  it('ruxsat etilmagan maydonni rad etadi', () => {
    // Bu ikki narsadan himoya: relation orqali boshqa jadvalga o'tish,
    // va indekssiz maydon bo'yicha to'liq skan (DoS).
    expect(() => parseSort('code:asc', ALLOWED, FALLBACK)).toThrowError(AppError);
    expect(() => parseSort('store.name:asc', ALLOWED, FALLBACK)).toThrowError(AppError);
  });

  it('ruxsat etilgan maydonni qabul qiladi', () => {
    expect(parseSort('expiresAt:asc', ALLOWED, FALLBACK)).toEqual([
      { expiresAt: 'asc' },
      { createdAt: 'desc' },
    ]);
  });

  it('bir nechta maydonni tartibda saqlaydi', () => {
    expect(parseSort('usedAt:asc,expiresAt:desc', ALLOWED, FALLBACK)).toEqual([
      { usedAt: 'asc' },
      { expiresAt: 'desc' },
      { createdAt: 'desc' },
    ]);
  });

  it('takroriy maydonni rad etadi', () => {
    expect(() => parseSort('createdAt:asc,createdAt:desc', ALLOWED, FALLBACK)).toThrowError(
      AppError,
    );
  });

  it('sort berilmasa fallback ishlatiladi', () => {
    expect(parseSort(undefined, ALLOWED, FALLBACK)).toEqual([{ createdAt: 'desc' }]);
  });

  it('barqaror tartib uchun fallback qo\'shiladi', () => {
    // Busiz: bir xil `expiresAt` qiymatli qatorlarning o'zaro tartibi
    // aniqlanmagan bo'lardi va pagination'da qator takrorlanishi yoki
    // tushib qolishi mumkin edi.
    const rules = parseSort('expiresAt:asc', ALLOWED, FALLBACK);
    expect(rules[rules.length - 1]).toEqual({ createdAt: 'desc' });
  });

  it('fallback allaqachon bo\'lsa ikki marta qo\'shmaydi', () => {
    expect(parseSort('createdAt:asc', ALLOWED, FALLBACK)).toEqual([{ createdAt: 'asc' }]);
  });
});

describe('pagination hisoblari', () => {
  it('skip/take to\'g\'ri hisoblanadi', () => {
    expect(toPrismaPagination({ page: 1, limit: 20 })).toEqual({ skip: 0, take: 20 });
    expect(toPrismaPagination({ page: 3, limit: 20 })).toEqual({ skip: 40, take: 20 });
  });

  it('totalPages yaxlitlanadi', () => {
    expect(buildPaginationMeta({ page: 1, limit: 20, total: 41 }).totalPages).toBe(3);
  });

  it('bo\'sh natijada ham totalPages kamida 1', () => {
    // 0 bo'lsa client "0-sahifa" ko'rsatib chalkashadi.
    expect(buildPaginationMeta({ page: 1, limit: 20, total: 0 }).totalPages).toBe(1);
  });
});
