import { Button, Space, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Pencil, Trash2 } from 'lucide-react';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { Neighborhood } from '../admin-types';

interface Props {
  query: TableQuery<Neighborhood>;
  onCreate: () => void;
  onEdit: (neighborhood: Neighborhood) => void;
  onDelete: (id: string) => void;
}

/** Mahallalar — tizimning eng yuqori bo'linishi. */
export function NeighborhoodsTab({ query, onCreate, onEdit, onDelete }: Props) {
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
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      width: 100,
      render: (_, n) => (
        <Space size="small">
          <Tooltip title="Tahrirlash">
            <Button size="small" icon={<Pencil size={14} />} onClick={() => onEdit(n)} />
          </Tooltip>
          <Tooltip title="O'chirish">
            <Button size="small" danger icon={<Trash2 size={14} />} onClick={() => onDelete(n.id)} />
          </Tooltip>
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
