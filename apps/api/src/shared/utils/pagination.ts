import {
  SortDirection,
  type PaginationMeta,
  type PaginatedResult,
  type SortRule,
} from '@qorgon/types';
import { AppError } from '../errors/app-error';

/** Prisma `skip`/`take` ga aylantirish. */
export function toPrismaPagination(params: { page: number; limit: number }): {
  skip: number;
  take: number;
} {
  return {
    skip: (params.page - 1) * params.limit,
    take: params.limit,
  };
}

export function buildPaginationMeta(params: {
  page: number;
  limit: number;
  total: number;
}): PaginationMeta {
  return {
    page: params.page,
    limit: params.limit,
    total: params.total,
    totalPages: Math.max(1, Math.ceil(params.total / params.limit)),
  };
}

export function paginated<T>(
  data: T[],
  params: { page: number; limit: number; total: number },
): PaginatedResult<T> {
  return { data, meta: buildPaginationMeta(params) };
}

/**
 * `sort` query'sini Prisma `orderBy` ga aylantiradi — OQ RO'YXAT bilan.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega oq ro'yxat majburiy:
 *
 *  1. XAVFSIZLIK — foydalanuvchi kiritgan maydon nomi to'g'ridan-to'g'ri
 *     Prisma `orderBy` ga tushsa, u relation maydonlari orqali boshqa
 *     jadvallarga murojaat qilishi mumkin.
 *  2. UNUMDORLIK — indekssiz maydon bo'yicha saralash katta jadvalda
 *     to'liq skan qiladi. Ataylab og'ir `sort` yuborish — DoS vektori.
 * ══════════════════════════════════════════════════════════════════════
 *
 * @param sort       Xom query qiymati (`"createdAt:desc,name:asc"`)
 * @param allowed    Ruxsat etilgan maydonlar (indeksga ega bo'lishi kerak)
 * @param fallback   `sort` berilmasa ishlatiladigan tartib
 */
export function parseSort<TField extends string>(
  sort: string | undefined,
  allowed: readonly TField[],
  fallback: SortRule,
): Array<Record<string, SortDirection>> {
  if (!sort) {
    return [{ [fallback.field]: fallback.direction }];
  }

  const allowedSet = new Set<string>(allowed);
  const rules: Array<Record<string, SortDirection>> = [];
  const seen = new Set<string>();

  for (const part of sort.split(',')) {
    const [field, direction] = part.split(':');

    if (!field || !direction) {
      throw AppError.validation(`sort qismi noto'g'ri: "${part}"`);
    }

    if (!allowedSet.has(field)) {
      throw AppError.validation(
        `"${field}" bo'yicha saralash mumkin emas. Ruxsat etilgan: ${allowed.join(', ')}`,
      );
    }

    // Takroriy maydon (`createdAt:asc,createdAt:desc`) — noaniq natija beradi.
    if (seen.has(field)) {
      throw AppError.validation(`"${field}" sort'da ikki marta uchradi`);
    }
    seen.add(field);

    if (direction !== SortDirection.ASC && direction !== SortDirection.DESC) {
      throw AppError.validation(`sort yo'nalishi "asc" yoki "desc" bo'lishi kerak`);
    }

    rules.push({ [field]: direction });
  }

  // Barqaror tartib uchun oxiriga fallback qo'shamiz: agar saralanayotgan
  // maydonda bir xil qiymatli qatorlar bo'lsa, ularning o'zaro tartibi
  // sahifalar orasida o'zgarib turmasin (aks holda pagination'da qator
  // takrorlanishi yoki tushib qolishi mumkin).
  if (!seen.has(fallback.field)) {
    rules.push({ [fallback.field]: fallback.direction });
  }

  return rules;
}
