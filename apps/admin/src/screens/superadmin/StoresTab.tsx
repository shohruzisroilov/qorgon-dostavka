import { Button, Select, Space, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Pencil, Wallet, Link, ShieldOff, ShieldCheck, Trash2 } from 'lucide-react';
import { formatPhone, formatMoneyWithCurrency } from '@qorgon/shared';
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
  onDelete: (storeId: string, storeName: string) => void;
}

/** Mahalladagi do'konlar. */
export function StoresTab({
  query,
  onCreate,
  onEdit,
  onToggleStatus,
  onAdjustBalance,
  onCreateInvite,
  onDelete,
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
      // `href` da XOM raqam qoladi: `tel:` sxemasi probelli qiymatni
      // ba'zi qurilmalarda noto'g'ri tushunadi. Ko'rinadigan matngina
      // formatlanadi.
      render: (phone: string | null) =>
        phone ? (
          <a href={`tel:${phone}`}>{formatPhone(phone)}</a>
        ) : (
          <span style={{ opacity: 0.5 }}>—</span>
        ),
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
      title: 'Balans',
      dataIndex: 'balance',
      key: 'balance',
      align: 'right',
      render: (balance: number | null | undefined) => (
        <span style={{ fontWeight: 600, color: (balance ?? 0) <= 0 ? '#ff4d4f' : undefined }}>
          {formatMoneyWithCurrency(balance ?? 0)}
        </span>
      ),
    },
    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      render: (_, store) => (
        <Space size="small" wrap>
          <Tooltip title="Tahrirlash">
            <Button size="small" icon={<Pencil size={14} />} onClick={() => onEdit(store)} />
          </Tooltip>
          <Tooltip title="Balans ±">
            <Button size="small" icon={<Wallet size={14} />} onClick={() => onAdjustBalance(store)} />
          </Tooltip>
          <Tooltip title="Invite yaratish">
            <Button size="small" type="primary" ghost icon={<Link size={14} />} onClick={() => onCreateInvite(store.id)} />
          </Tooltip>
          <Tooltip title={store.status === 'ACTIVE' ? 'Bloklash' : 'Aktivlashtirish'}>
            <Button
              size="small"
              danger={store.status === 'ACTIVE'}
              icon={store.status === 'ACTIVE' ? <ShieldOff size={14} /> : <ShieldCheck size={14} />}
              onClick={() => onToggleStatus(store.id, store.status)}
            />
          </Tooltip>
          <Tooltip title="O'chirish">
            <Button
              size="small"
              danger
              icon={<Trash2 size={14} />}
              onClick={() => onDelete(store.id, store.name)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <DataTable
      title="Do'konlar boshqaruvi"
      query={query}
      columns={columns}
      searchPlaceholder="Nomi bo'yicha qidirish"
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
