import { Button, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { GlobalUser } from '../admin-types';

interface Props {
  query: TableQuery<GlobalUser>;
  onToggleRoleStatus: (roleId: string, currentStatus: string) => void;
}

/**
 * Tizimdagi barcha foydalanuvchilar.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bloklash ROL darajasida, foydalanuvchi darajasida emas
 *
 *  Ilgari bu yerda bitta tugma bor edi: yorlig'i `user.isBlocked` ni
 *  ko'rsatardi, lekin bosilganda `roles[0]` ning holatini
 *  o'zgartirardi. Rolsiz foydalanuvchida esa so'rov
 *  `/admin/users/roles/undefined/status` ga ketardi.
 *
 *  Endpoint aslida ROLNI o'zgartiradi, shuning uchun har bir rol
 *  o'z tugmasini oldi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function AllUsersTab({ query, onToggleRoleStatus }: Props) {
  const columns: TableProps<GlobalUser>['columns'] = [
    {
      title: 'Foydalanuvchi',
      key: 'name',
      render: (_, u) => (
        <div>
          <div style={{ fontWeight: 600 }}>
            {u.firstName} {u.lastName ?? ''}
            {u.isBlocked && (
              <Tag color="warning" style={{ marginLeft: 8 }}>
                Bloklangan
              </Tag>
            )}
          </div>
          <div style={{ fontSize: 12, opacity: 0.6 }}>
            {u.telegramUsername ? `@${u.telegramUsername}` : 'Telegram yo’q'}
            {u.phoneNumber ? ` · ${u.phoneNumber}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Rollar',
      key: 'roles',
      render: (_, u) =>
        u.roles.length === 0 ? (
          <span style={{ opacity: 0.5 }}>rol biriktirilmagan</span>
        ) : (
          <Space direction="vertical" size={4}>
            {u.roles.map((r) => (
              <Space key={r.id} size={8}>
                <Tag color={r.status === 'ACTIVE' ? 'blue' : 'warning'}>{r.roleName}</Tag>
                <span style={{ fontSize: 12, opacity: 0.6 }}>
                  {r.neighborhoodName ?? 'Global'}
                </span>
                <Button
                  size="small"
                  danger={r.status === 'ACTIVE'}
                  onClick={() => onToggleRoleStatus(r.id, r.status)}
                >
                  {r.status === 'ACTIVE' ? 'Bloklash' : 'Ochish'}
                </Button>
              </Space>
            ))}
          </Space>
        ),
    },
    {
      title: "Ro'yxatdan o'tgan",
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (v: string) => new Date(v).toLocaleDateString('uz-UZ'),
    },
  ];

  return (
    <DataTable
      title="Foydalanuvchilar boshqaruvi"
      query={query}
      columns={columns}
      searchPlaceholder="Ism, username, telefon yoki login"
    />
  );
}
