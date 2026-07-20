import { Button, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { Neighborhood } from '../admin-types';

interface Props {
  query: TableQuery<Neighborhood>;
  onCreate: () => void;
  onEdit: (neighborhood: Neighborhood) => void;
}

/** Mahallalar — tizimning eng yuqori bo'linishi. */
export function NeighborhoodsTab({ query, onCreate, onEdit }: Props) {
  const columns: TableProps<Neighborhood>['columns'] = [
    {
      title: 'Nomi',
      dataIndex: 'name',
      key: 'name',
      render: (name: string) => <span style={{ fontWeight: 600 }}>{name}</span>,
    },
    {
      title: 'Region',
      dataIndex: 'region',
      key: 'region',
      render: (v: string | null) => v ?? <span style={{ opacity: 0.5 }}>—</span>,
    },
    {
      title: 'Radius',
      dataIndex: 'radiusMeters',
      key: 'radiusMeters',
      align: 'right',
      render: (v: number | null) =>
        v ? `${v.toLocaleString('uz-UZ')} m` : <span style={{ opacity: 0.5 }}>—</span>,
    },
    {
      title: 'Markaz',
      key: 'center',
      render: (_, n) =>
        n.centerLat && n.centerLng ? (
          <span style={{ fontSize: 12, opacity: 0.75 }}>
            {n.centerLat}, {n.centerLng}
          </span>
        ) : (
          <Tag>koordinatasiz</Tag>
        ),
    },
    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      render: (_, n) => (
        <Space size="small">
          <Button size="small" onClick={() => onEdit(n)}>
            Tahrirlash
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <DataTable
      title="Mahallalar"
      query={query}
      columns={columns}
      searchPlaceholder="Nomi yoki region bo'yicha qidirish"
      action={
        <Button type="primary" onClick={onCreate}>
          + Mahalla qo'shish
        </Button>
      }
    />
  );
}
