import { Button, Select, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { AdminStore } from '../admin-types';

interface Props {
  query: TableQuery<AdminStore>;
  onCreate: () => void;
  onEdit: (store: AdminStore) => void;
  onToggleStatus: (storeId: string, currentStatus: string) => void;
  onAdjustBalance: (store: AdminStore) => void;
  onCreateInvite: (storeId: string) => void;
}

/** Mahalladagi do'konlar. */
export function StoresTab({
  query,
  onCreate,
  onEdit,
  onToggleStatus,
  onAdjustBalance,
  onCreateInvite,
}: Props) {
  const columns: TableProps<AdminStore>['columns'] = [
    {
      title: 'Nomi',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, store) => (
        <div>
          <div style={{ fontWeight: 600 }}>{name}</div>
          <div style={{ fontSize: 12, opacity: 0.6 }}>{store.category ?? '—'}</div>
        </div>
      ),
    },
    {
      title: 'Telefon',
      dataIndex: 'phoneNumber',
      key: 'phoneNumber',
      // Telefon havola: admin ko'pincha do'konga qo'ng'iroq qilishi
      // kerak bo'ladi va raqamni qo'lda ko'chirish ortiqcha ish.
      render: (phone: string | null) =>
        phone ? <a href={`tel:${phone}`}>{phone}</a> : <span style={{ opacity: 0.5 }}>—</span>,
    },
    {
      title: 'Manzil',
      dataIndex: 'address',
      key: 'address',
      render: (address: string | null) => address ?? <span style={{ opacity: 0.5 }}>—</span>,
    },
    {
      title: 'Holat',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={status === 'ACTIVE' ? 'success' : 'warning'}>{status}</Tag>
      ),
    },
    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      render: (_, store) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => onEdit(store)}>
            Tahrirlash
          </Button>
          <Button size="small" onClick={() => onAdjustBalance(store)}>
            Balans ±
          </Button>
          <Button size="small" type="primary" ghost onClick={() => onCreateInvite(store.id)}>
            Invite
          </Button>
          <Button
            size="small"
            danger={store.status === 'ACTIVE'}
            onClick={() => onToggleStatus(store.id, store.status)}
          >
            {store.status === 'ACTIVE' ? 'Bloklash' : 'Aktivlashtirish'}
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <DataTable
      title="Do'konlar boshqaruvi"
      query={query}
      columns={columns}
      searchPlaceholder="Nomi yoki manzili bo'yicha qidirish"
      action={
        <Button type="primary" onClick={onCreate}>
          + Do'kon qo'shish
        </Button>
      }
      filters={
        <Select
          allowClear
          placeholder="Holat"
          style={{ width: 150 }}
          value={query.params.filters.status}
          onChange={(v) => query.setFilter('status', v)}
          options={[
            { value: 'ACTIVE', label: 'Faol' },
            { value: 'INACTIVE', label: 'Bloklangan' },
          ]}
        />
      }
    />
  );
}
