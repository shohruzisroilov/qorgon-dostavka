import { Button, Space, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Pencil, UserX } from 'lucide-react';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { GlobalUser } from '../admin-types';

interface Props {
  query: TableQuery<GlobalUser>;
  onCreate: () => void;
  onEdit: (user: GlobalUser) => void;
  onRevoke: (userRoleId: string) => void;
}

interface Assignment {
  /** `UserRole.id` — tahrirlash va bekor qilish endpoint'lari shuni oladi. */
  id: string;
  fullName: string;
  username: string | null;
  neighborhoodName: string | null;
  status: string;
  /** Tahrirlash oynasini to'ldirish uchun xom yozuv. */
  user: GlobalUser;
}

/**
 * Tayinlangan SUPER_ADMIN'lar.
 *
 * Har bir userda bitta rol bo'lgani uchun bitta odam — ko'pi bilan
 * bitta qator. Ro'yxat baribir rol yozuvidan quriladi (`user.role.id`),
 * chunki tahrirlash va bekor qilish endpoint'lari aynan `UserRole` ni
 * oladi.
 *
 * DIQQAT: filtrlash SAHIFA ICHIDA bo'ladi — server barcha
 * foydalanuvchilarni qaytaradi va biz undan super-adminlarni
 * ajratamiz. Ya'ni "jami" soni sahifadagi super-adminlar sonini
 * ko'rsatmaydi. Super-admin soni kichik bo'lgani uchun bu hozircha
 * yetarli; o'sib ketsa, backend'ga `roleName` filtri qo'shiladi.
 */
export function SuperAdminsTab({ query, onCreate, onEdit, onRevoke }: Props) {
  const assignments: Assignment[] = query.rows.flatMap((user) =>
    user.role?.roleName === 'SUPER_ADMIN'
      ? [
          {
            id: user.role.id,
            fullName: `${user.firstName} ${user.lastName ?? ''}`.trim(),
            username: user.username,
            neighborhoodName: user.role.neighborhoodName,
            status: user.role.status,
            user,
          },
        ]
      : [],
  );

  const columns: TableProps<Assignment>['columns'] = [
    {
      title: 'F.I.SH',
      dataIndex: 'fullName',
      key: 'fullName',
      render: (v: string) => <span style={{ fontWeight: 600 }}>{v}</span>,
    },
    {
      title: 'Login',
      dataIndex: 'username',
      key: 'username',
      // Login — bu odam saytga aynan shu bilan kiradi, shuning uchun
      // uni boshqa matndan ajratib turadigan monospace shrift.
      render: (v: string | null) =>
        v ? (
          <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}>{v}</span>
        ) : (
          <span style={{ opacity: 0.5 }}>—</span>
        ),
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
      width: 100,
      render: (_, row) => (
        <Space size="small">
          <Tooltip title="Tahrirlash">
            <Button size="small" icon={<Pencil size={14} />} onClick={() => onEdit(row.user)} />
          </Tooltip>
          <Tooltip title="Huquqni olish">
            <Button size="small" danger icon={<UserX size={14} />} onClick={() => onRevoke(row.id)} />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <DataTable<Assignment>
      title="Super Adminlar"
      query={{ ...query, rows: assignments } as unknown as TableQuery<Assignment>}
      columns={columns}
      searchPlaceholder="Ism yoki login bo'yicha qidirish"
      rowKey={(row) => row.id}
      action={
        <Button type="primary" onClick={onCreate}>
          + Super Admin qo'shish
        </Button>
      }
    />
  );
}
