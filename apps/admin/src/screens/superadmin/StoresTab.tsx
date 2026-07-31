import { Button, Select, Space, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Pencil, Wallet, Link, ShieldOff, ShieldCheck, Trash2 } from 'lucide-react';
import { ENTITY_STATUS_LABEL, entityStatusLabel, formatMoneyWithCurrency, formatPhone } from '@qorgon/shared';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { AdminStore } from '../admin-types';
import { resolveImageUrl } from '../../image-url';

interface Props {
  query: TableQuery<AdminStore>;
  onCreate: () => void;
  onEdit: (store: AdminStore) => void;
  onToggleStatus: (storeId: string, currentStatus: string) => void;
  onAdjustBalance: (store: AdminStore) => void;
  onCreateInvite: (storeId: string) => void;
  onDelete: (storeId: string) => void;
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
      render: (name: string, store) => {
        const imageUrl = resolveImageUrl(store.imageUrl);
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                overflow: 'hidden',
                background: 'rgba(148, 163, 184, 0.12)',
                flexShrink: 0,
              }}
            >
              {imageUrl && (
                <img src={imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              )}
            </div>
            <div>
              <div style={{ fontWeight: 600 }}>{name}</div>
              <div style={{ fontSize: 12, opacity: 0.6 }}>{store.category ?? '—'}</div>
            </div>
          </div>
        );
      },
    },
    {
      title: 'Telefon',
      dataIndex: 'phoneNumber',
      key: 'phoneNumber',
      render: (phone: string | null) =>
        phone ? (
          <a href={`tel:${phone}`}>{formatPhone(phone)}</a>
        ) : (
          <span style={{ opacity: 0.5 }}>—</span>
        ),
    },
    {
      title: 'Smena',
      dataIndex: 'isOpen',
      key: 'isOpen',
      render: (isOpen: boolean) => (
        <Tag color={isOpen ? 'success' : 'default'}>{isOpen ? '● Ochiq' : 'Yopiq'}</Tag>
      ),
    },
    {
      title: 'Ruxsat',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={status === 'ACTIVE' ? 'success' : 'warning'}>{entityStatusLabel(status)}</Tag>
      ),
    },
    {
      title: 'Komissiya',
      dataIndex: 'commissionAmount',
      key: 'commissionAmount',
      align: 'right',
      // Bo'sh qiymat "0 so'm" emas, "umumiy tarif" degani — shuning
      // uchun tire emas, aniq yozuv ko'rsatiladi.
      render: (commission: string | null | undefined) =>
        commission ? (
          <span style={{ fontWeight: 600 }}>{formatMoneyWithCurrency(Number(commission))}</span>
        ) : (
          <Tooltip title="Mahalla uchun belgilangan umumiy komissiya ishlaydi">
            <span style={{ opacity: 0.5 }}>Umumiy</span>
          </Tooltip>
        ),
    },
    {
      title: 'Balans',
      dataIndex: 'balance',
      key: 'balance',
      align: 'right',
      render: (balance: number | null | undefined) => (
        <span style={{ fontWeight: 600, color: (balance ?? 0) <= 0 ? 'var(--stop-ink)' : undefined }}>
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
              onClick={() => onDelete(store.id)}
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
        <Space wrap>
          <Select
            allowClear
            placeholder="Ruxsat"
            style={{ width: 140 }}
            value={query.params.filters.status}
            onChange={(v) => query.setFilter('status', v)}
            options={[
              { value: 'ACTIVE', label: ENTITY_STATUS_LABEL.ACTIVE },
              { value: 'INACTIVE', label: ENTITY_STATUS_LABEL.INACTIVE },
            ]}
          />
          <Select
            allowClear
            placeholder="Smena"
            style={{ width: 140 }}
            value={query.params.filters.isOpen}
            onChange={(v) => query.setFilter('isOpen', v)}
            options={[
              { value: 'true', label: 'Ochiq' },
              { value: 'false', label: 'Yopiq' },
            ]}
          />
        </Space>
      }
    />
  );
}
