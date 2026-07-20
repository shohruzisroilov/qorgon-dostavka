import { Button, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { GlobalUser } from '../admin-types';

interface Props {
  query: TableQuery<GlobalUser>;
  onCreate: () => void;
  onRevoke: (userRoleId: string) => void;
}

interface Assignment {
  id: string;
  fullName: string;
  neighborhoodName: string | null;
  status: string;
}

/**
 * Tayinlangan SUPER_ADMIN'lar.
 *
 * Ro'yxat foydalanuvchilardan emas, ularning ROLLARIDAN yig'iladi:
 * bitta odam bir nechta mahallada super-admin bo'lishi mumkin va har
 * biri alohida qator sifatida chiqib, alohida bekor qilinadi.
 *
 * DIQQAT: filtrlash SAHIFA ICHIDA bo'ladi — server barcha
 * foydalanuvchilarni qaytaradi va biz undan super-adminlarni
 * ajratamiz. Ya'ni "jami" soni sahifadagi super-adminlar sonini
 * ko'rsatmaydi. Super-admin soni kichik bo'lgani uchun bu hozircha
 * yetarli; o'sib ketsa, backend'ga `roleName` filtri qo'shiladi.
 */
export function SuperAdminsTab({ query, onCreate, onRevoke }: Props) {
  const assignments: Assignment[] = query.rows.flatMap((user) =>
    user.roles
      .filter((role) => role.roleName === 'SUPER_ADMIN')
      .map((role) => ({
        id: role.id,
        fullName: `${user.firstName} ${user.lastName ?? ''}`.trim(),
        neighborhoodName: role.neighborhoodName,
        status: role.status,
      })),
  );

  const columns: TableProps<Assignment>['columns'] = [
    {
      title: 'F.I.SH',
      dataIndex: 'fullName',
      key: 'fullName',
      render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: 'Mahalla',
      dataIndex: 'neighborhoodName',
      key: 'neighborhoodName',
      render: (v: string | null) => v ?? <Tag>biriktirilmagan</Tag>,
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
      render: (_, row) => (
        <Space size="small">
          <Button size="small" danger onClick={() => onRevoke(row.id)}>
            Huquqni olish
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <DataTable<Assignment>
      title="Super Adminlar"
      query={{ ...query, rows: assignments } as unknown as TableQuery<Assignment>}
      columns={columns}
      searchPlaceholder="Ism bo'yicha qidirish"
      rowKey={(row) => row.id}
      action={
        <Button type="primary" onClick={onCreate}>
          + Super Admin tayinlash
        </Button>
      }
    />
  );
}
