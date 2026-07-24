import { Button, Space, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Ban, CircleCheck, Pencil, Trash2 } from 'lucide-react';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { Neighborhood } from '../admin-types';

interface Props {
  query: TableQuery<Neighborhood>;
  onCreate: () => void;
  onEdit: (neighborhood: Neighborhood) => void;
  onDelete: (id: string) => void;
  /** `isActive` — YANGI kutilayotgan holat (false = bloklash). */
  onToggleActive: (id: string, isActive: boolean) => void;
}

/** Mahallalar — tizimning eng yuqori bo'linishi. */
export function NeighborhoodsTab({ query, onCreate, onEdit, onDelete, onToggleActive }: Props) {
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
      title: 'Holat',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 130,
      render: (isActive: boolean) =>
        isActive ? (
          <Tag color="green">Faol</Tag>
        ) : (
          // Bloklangan mahalla mijozlarga ko'rinmaydi.
          <Tag color="red">Bloklangan</Tag>
        ),
    },

    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      width: 140,
      render: (_, n) => (
        <Space size="small">
          <Tooltip title="Tahrirlash">
            <Button size="small" icon={<Pencil size={14} />} onClick={() => onEdit(n)} />
          </Tooltip>
          {n.isActive ? (
            <Tooltip title="Bloklash — mijozlarga ko'rinmaydi">
              <Button
                size="small"
                danger
                icon={<Ban size={14} />}
                onClick={() => onToggleActive(n.id, false)}
              />
            </Tooltip>
          ) : (
            <Tooltip title="Blokdan chiqarish">
              <Button
                size="small"
                icon={<CircleCheck size={14} />}
                onClick={() => onToggleActive(n.id, true)}
              />
            </Tooltip>
          )}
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
