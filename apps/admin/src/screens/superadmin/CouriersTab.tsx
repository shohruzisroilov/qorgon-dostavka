import { Button, Select, Space, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Pencil, Wallet, Link, ShieldOff, ShieldCheck, Trash2 } from 'lucide-react';
import { formatPhone, formatMoneyWithCurrency } from '@qorgon/shared';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { AdminCourier } from '../admin-types';

interface Props {
  query: TableQuery<AdminCourier>;
  onCreate: () => void;
  onEdit: (courier: AdminCourier) => void;
  onToggleStatus: (courierId: string, currentStatus: string) => void;
  onAdjustBalance: (courier: AdminCourier) => void;
  onCreateInvite: (courierId: string) => void;
  onDelete: (courierId: string, courierName: string) => void;
}

/**
 * Mahalladagi kuryerlar.
 *
 * Ikkita MUSTAQIL holat ko'rsatiladi va ularni chalkashtirmaslik kerak:
 *   • `isOnline` — kuryerning o'zi smenani yoqqan/o'chirgan
 *   • `status`   — admin qo'ygan ruxsat (ACTIVE / INACTIVE)
 *
 * Bloklangan kuryer onlayn ko'rinishi mumkin, lekin unga buyurtma
 * biriktirilmaydi.
 */
export function CouriersTab({
  query,
  onCreate,
  onEdit,
  onToggleStatus,
  onAdjustBalance,
  onCreateInvite,
  onDelete,
}: Props) {
  const columns: TableProps<AdminCourier>['columns'] = [
    {
      title: 'F.I.SH',
      dataIndex: 'fullName',
      key: 'fullName',
      render: (name: string, c) => (
        <div>
          <div style={{ fontWeight: 600 }}>{name}</div>
          <div style={{ fontSize: 12, opacity: 0.6 }}>{c.vehicleType ?? '—'}</div>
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
      title: 'Smena',
      dataIndex: 'isOnline',
      key: 'isOnline',
      render: (isOnline: boolean) => (
        <Tag color={isOnline ? 'success' : 'default'}>{isOnline ? '● Onlayn' : 'Oflayn'}</Tag>
      ),
    },
    {
      title: 'Ruxsat',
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
      render: (_, courier) => (
        <Space size="small" wrap>
          <Tooltip title="Tahrirlash">
            <Button size="small" icon={<Pencil size={14} />} onClick={() => onEdit(courier)} />
          </Tooltip>
          <Tooltip title="Balans ±">
            <Button size="small" icon={<Wallet size={14} />} onClick={() => onAdjustBalance(courier)} />
          </Tooltip>
          <Tooltip title="Invite yaratish">
            <Button size="small" type="primary" ghost icon={<Link size={14} />} onClick={() => onCreateInvite(courier.id)} />
          </Tooltip>
          <Tooltip title={courier.status === 'ACTIVE' ? 'Bloklash' : 'Aktivlashtirish'}>
            <Button
              size="small"
              danger={courier.status === 'ACTIVE'}
              icon={courier.status === 'ACTIVE' ? <ShieldOff size={14} /> : <ShieldCheck size={14} />}
              onClick={() => onToggleStatus(courier.id, courier.status)}
            />
          </Tooltip>
          <Tooltip title="O'chirish">
            <Button
              size="small"
              danger
              icon={<Trash2 size={14} />}
              onClick={() => onDelete(courier.id, courier.fullName)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <DataTable
      title="Kuryerlar boshqaruvi"
      query={query}
      columns={columns}
      searchPlaceholder="Ism yoki telefon bo'yicha qidirish"
      action={
        <Button type="primary" onClick={onCreate}>
          + Kuryer qo'shish
        </Button>
      }
      filters={
        <Space wrap>
          <Select
            allowClear
            placeholder="Ruxsat"
            style={{ width: 150 }}
            value={query.params.filters.status}
            onChange={(v) => query.setFilter('status', v)}
            options={[
              { value: 'ACTIVE', label: 'Faol' },
              { value: 'INACTIVE', label: 'Bloklangan' },
            ]}
          />
          <Select
            allowClear
            placeholder="Smena"
            style={{ width: 140 }}
            value={query.params.filters.isOnline}
            onChange={(v) => query.setFilter('isOnline', v)}
            options={[
              { value: 'true', label: 'Onlayn' },
              { value: 'false', label: 'Oflayn' },
            ]}
          />
        </Space>
      }
    />
  );
}
