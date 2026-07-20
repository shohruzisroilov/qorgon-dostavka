import { z } from 'zod';
import { PAGINATION_DEFAULTS } from '@qorgon/types';

/**
 * Barcha ro'yxat endpoint'lari uchun umumiy query parametrlari.
 *
 * `coerce` ishlatiladi, chunki query string'dan hamma narsa `string`
 * bo'lib keladi (`?page=2` → `"2"`).
 */
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(PAGINATION_DEFAULTS.PAGE),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(
      PAGINATION_DEFAULTS.MAX_LIMIT,
      `limit ${PAGINATION_DEFAULTS.MAX_LIMIT} dan oshmasligi kerak`,
    )
    .default(PAGINATION_DEFAULTS.LIMIT),
  /**
   * Format: `field:direction`, vergul bilan bir nechta.
   * Masalan: `createdAt:desc` yoki `status:asc,createdAt:desc`
   *
   * Bu yerda faqat FORMAT tekshiriladi. Qaysi maydonlarga ruxsat
   * berilgani — endpoint darajasidagi oq ro'yxat (`parseSort`) ishi.
   */
  sort: z
    .string()
    .max(200)
    .regex(
      /^[a-zA-Z]+:(asc|desc)(,[a-zA-Z]+:(asc|desc))*$/,
      'sort formati: `maydon:asc` yoki `maydon:desc`, vergul bilan ajratilgan',
    )
    .optional(),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/** Sana oralig'i filtri — bir nechta modulda ishlatiladi. */
export const dateRangeQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;
