/** Ro'yxat javoblaridagi `meta` bloki. */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

export const SortDirection = {
  ASC: 'asc',
  DESC: 'desc',
} as const;

export type SortDirection = (typeof SortDirection)[keyof typeof SortDirection];

export interface SortRule {
  field: string;
  direction: SortDirection;
}

export const PAGINATION_DEFAULTS = {
  PAGE: 1,
  LIMIT: 20,
  /**
   * Chegarasiz `limit` — DoS vektori: bitta so'rov bilan butun jadvalni
   * tortib olish mumkin bo'lardi.
   */
  MAX_LIMIT: 100,
} as const;
