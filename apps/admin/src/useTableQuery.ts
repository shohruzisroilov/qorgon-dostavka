import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { PaginationMeta } from '@qorgon/types';

/**
 * Server tomonda sahifalanadigan jadval uchun holat + so'rov.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega server tomonda
 *
 *  AntD `Table` o'zi ham sahifalay oladi, lekin buning uchun BUTUN
 *  ro'yxatni brauzerga yuklash kerak. Do'kon yoki buyurtma soni
 *  o'sganda bu sekinlashadi va oxir-oqibat brauzerni qotiradi.
 *
 *  Shuning uchun `pagination.total` serverdan olinadi va `Table`
 *  o'zining ichki sahifalashini ishlatmaydi — u faqat joriy
 *  sahifani ko'rsatadi.
 *
 *  `keepPreviousData`: sahifa almashganda jadval BO'SHAB QOLMAYDI,
 *  eski qatorlar yangi ma'lumot kelguncha turadi. Busiz har bosishda
 *  jadval sakrab, ko'z charchatadi.
 * ══════════════════════════════════════════════════════════════════════
 */

export interface TableParams {
  page: number;
  limit: number;
  search: string;
  /** Endpointga xos qo'shimcha filtrlar. */
  filters: Record<string, string | undefined>;
}

const DEFAULT_PARAMS: TableParams = {
  page: 1,
  limit: 10,
  search: '',
  filters: {},
};

/** `TableParams` ni query string'ga aylantiradi. */
export function toQueryString(params: TableParams): string {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));

  if (params.search) qs.set('search', params.search);

  for (const [key, value] of Object.entries(params.filters)) {
    if (value) qs.set(key, value);
  }

  return qs.toString();
}

export function useTableQuery<T>(options: {
  /** react-query kaliti uchun barqaror nom. */
  key: string;
  enabled: boolean;
  /** Sahifani oladi. `params` avtomatik query string'ga aylantiriladi. */
  fetchPage: (queryString: string) => Promise<{ data: T[]; meta?: PaginationMeta }>;
  initialFilters?: Record<string, string | undefined>;
}) {
  const [params, setParams] = useState<TableParams>({
    ...DEFAULT_PARAMS,
    filters: options.initialFilters ?? {},
  });

  const query = useQuery({
    queryKey: ['admin', options.key, params],
    enabled: options.enabled,
    queryFn: () => options.fetchPage(toQueryString(params)),
    placeholderData: keepPreviousData,
  });

  return {
    rows: query.data?.data ?? [],
    total: query.data?.meta?.total ?? 0,
    loading: query.isFetching,
    params,

    /** Sahifa almashtirish — AntD `Table.onChange` uchun. */
    setPage: (page: number, limit: number) =>
      setParams((p) => ({ ...p, page, limit })),

    /**
     * Qidiruv. Sahifa BIRINCHIGA qaytariladi: 5-sahifada turib
     * qidirsangiz, natija 1 sahifadan iborat bo'lishi mumkin va
     * bo'sh ekran ko'rinardi.
     */
    setSearch: (search: string) => setParams((p) => ({ ...p, search, page: 1 })),

    setFilter: (name: string, value: string | undefined) =>
      setParams((p) => ({ ...p, filters: { ...p.filters, [name]: value }, page: 1 })),
  };
}

export type TableQuery<T> = ReturnType<typeof useTableQuery<T>>;
