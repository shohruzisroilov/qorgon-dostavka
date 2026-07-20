import { Button, Select, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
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
      render: (phone: string | null) =>
        phone ? <a href={`tel:${phone}`}>{phone}</a> : <span style={{ opacity: 0.5 }}>—</span>,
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
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      render: (_, courier) => (
        <Space size="small" wrap>
          <Button size="small" onClick={() => onEdit(courier)}>
            Tahrirlash
          </Button>
          <Button size="small" onClick={() => onAdjustBalance(courier)}>
            Balans ±
          </Button>
          <Button size="small" type="primary" ghost onClick={() => onCreateInvite(courier.id)}>
            Invite
          </Button>
          <Button
            size="small"
            danger={courier.status === 'ACTIVE'}
            onClick={() => onToggleStatus(courier.id, courier.status)}
          >
            {courier.status === 'ACTIVE' ? 'Bloklash' : 'Aktivlashtirish'}
          </Button>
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
