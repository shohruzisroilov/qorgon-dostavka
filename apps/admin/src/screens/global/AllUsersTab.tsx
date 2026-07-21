import { Button, Space, Tag } from 'antd';
import type { TableProps } from 'antd';
import { formatPhone } from '@qorgon/shared';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { GlobalUser } from '../admin-types';

interface Props {
  query: TableQuery<GlobalUser>;
  onToggleRoleStatus: (roleId: string, currentStatus: string) => void;
  onDeleteUser: (userId: string) => void;
}

/**
 * Tizimdagi barcha foydalanuvchilar.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bloklash ROL darajasida, foydalanuvchi darajasida emas
 *
 *  Endpoint `User.isBlocked` ni emas, `UserRole.status` ni
 *  o'zgartiradi. Har bir userda aynan bitta rol bor, shuning uchun
 *  ustunda ham bitta yorliq va bitta tugma.
 * ══════════════════════════════════════════════════════════════════════
 */
export function AllUsersTab({ query, onToggleRoleStatus, onDeleteUser }: Props) {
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
            {u.username ? `Login: ${u.username}` : u.telegramUsername ? `@${u.telegramUsername}` : ''}
            {u.phoneNumber ? ` · ${formatPhone(u.phoneNumber)}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Rol',
      key: 'role',
      render: (_, u) =>
        !u.role ? (
          <span style={{ opacity: 0.5 }}>rol biriktirilmagan</span>
        ) : (
          <Space size={8}>
            <Tag color={u.role.status === 'ACTIVE' ? 'blue' : 'warning'}>{u.role.roleName}</Tag>
            <span style={{ fontSize: 12, opacity: 0.6 }}>
              {u.role.neighborhoodName ?? 'Global'}
            </span>
            <Button
              size="small"
              danger={u.role.status === 'ACTIVE'}
              onClick={() => onToggleRoleStatus(u.role!.id, u.role!.status)}
            >
              {u.role.status === 'ACTIVE' ? 'Bloklash' : 'Ochish'}
            </Button>
          </Space>
        ),
    },
    {
      title: "Ro'yxatdan o'tgan",
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (v: string) => new Date(v).toLocaleDateString('uz-UZ'),
    },
    {
      title: 'Amallar',
      key: 'actions',
      width: 120,
      render: (_, u) =>
        // ADMIN hisobini o'chirib bo'lmaydi — tugma ham ko'rsatilmaydi.
        u.role?.roleName === 'ADMIN' ? null : (
          <Button size="small" danger onClick={() => onDeleteUser(u.id)}>
            O'chirish
          </Button>
        ),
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
