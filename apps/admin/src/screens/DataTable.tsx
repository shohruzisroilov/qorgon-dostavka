import { Button, Input, Space, Table } from 'antd';
import type { TableProps } from 'antd';
import type { ReactNode } from 'react';
import type { TableQuery } from '../useTableQuery';

interface Props<T> {
  title: string;
  query: TableQuery<T>;
  columns: TableProps<T>['columns'];
  /** Qidiruv maydonidagi tushuntirish matni. */
  searchPlaceholder: string;
  /** Sarlavha yonidagi amal (masalan "+ Qo'shish"). */
  action?: ReactNode;
  /** Qidiruv qatoriga qo'shimcha filtrlar. */
  filters?: ReactNode;
  rowKey?: (row: T) => string;
}

/**
 * Server tomonda sahifalanadigan jadval.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Sahifalash SERVERDA
 *
 *  `pagination.total` serverdan keladi va `dataSource` faqat JORIY
 *  sahifani o'z ichiga oladi. AntD bunday holatda o'zining ichki
 *  sahifalashini o'chirib qo'yadi va faqat boshqaruv elementlarini
 *  ko'rsatadi.
 *
 *  Agar `total` berilmasa, AntD `dataSource.length` ni umumiy son deb
 *  biladi va "1-10 / 10" ko'rsatardi — bazada mingta yozuv bo'lsa ham.
 *
 *  QIDIRUV `onSearch` da, `onChange` da EMAS. Har harfda so'rov
 *  yuborish serverni behuda yuklaydi; foydalanuvchi Enter bosadi
 *  yoki lupani bosadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function DataTable<T extends object>({
  title,
  query,
  columns,
  searchPlaceholder,
  action,
  filters,
  rowKey,
}: Props<T>) {
  const page = query.params.page ?? 1;
  const limit = query.params.limit ?? 10;

  const numberedColumns = [
    {
      title: 'N',
      key: 'row_number',
      width: 60,
      align: 'center' as const,
      render: (_text: any, _record: any, index: number) => (page - 1) * limit + index + 1,
    },
    ...(columns ?? []),
  ];

  return (
    <div>
      <div
        className="admin-toolbar"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        <h3 style={{ fontSize: 18, margin: 0 }}>{title}</h3>
        {action}
      </div>

      {/* `admin-filters` — 992px dan tor ekranda qidiruv va filtrlarni
          to'liq kenglikka cho'zadi (qarang: admin.css). */}
      <Space className="admin-filters" style={{ marginBottom: 16 }} wrap>
        <Input.Search
          placeholder={searchPlaceholder}
          allowClear
          defaultValue={query.params.search}
          onSearch={query.setSearch}
          style={{ width: 280, maxWidth: '100%' }}
        />
        {filters}
        {query.params.search && (
          <Button type="link" onClick={() => query.setSearch('')}>
            Tozalash
          </Button>
        )}
      </Space>

      <Table<T>
        columns={numberedColumns}
        dataSource={query.rows}
        loading={query.loading}
        rowKey={rowKey ?? ((row: any) => row.id)}
        size="middle"
        // Tor ekranda jadval sahifani cho'zmasin — o'zi siljisin.
        scroll={{ x: 'max-content' }}
        pagination={{
          current: query.params.page,
          pageSize: query.params.limit,
          total: query.total,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          showTotal: (total, [from, to]) => `${from}–${to} / jami ${total}`,
          onChange: query.setPage,
        }}
      />
    </div>
  );
}
