import { Button, Select, Space, Tag, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { Trash2, UserMinus } from 'lucide-react';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { AdminUserRole } from '../admin-types';
import { ROLE_LABEL, USER_ROLE_STATUS_LABEL, roleLabel, userRoleStatusLabel } from '@qorgon/shared';

interface Props {
  query: TableQuery<AdminUserRole>;
  onToggleStatus: (roleId: string, currentStatus: string) => void;
  onRevertToCustomer: (roleId: string) => void;
  onDelete: (userId: string) => void;
}

/** Rolni mijozga qaytarish faqat shu rollarga tegishli. */
const REVERTIBLE_ROLES = new Set(['STORE_OWNER', 'COURIER']);

/**
 * Mahalladagi rol biriktirmalari.
 *
 * Bu FOYDALANUVCHILAR emas, ROLLAR ro'yxati: bitta odam ham do'kon
 * egasi, ham kuryer bo'lsa, u ikki qator bo'lib chiqadi va ularni
 * alohida bloklash mumkin. `id` — `userRoleId`, `userId` emas.
 */
export function UsersTab({ query, onToggleStatus, onRevertToCustomer, onDelete }: Props) {
  const columns: TableProps<AdminUserRole>['columns'] = [
    {
      title: 'F.I.SH',
      dataIndex: 'fullName',
      key: 'fullName',
      render: (name: string, u) => (
        <div>
          <div style={{ fontWeight: 600 }}>{name}</div>
          <div style={{ fontSize: 12, opacity: 0.6 }}>
            {u.username ? `Login: ${u.username}` : u.telegramUsername ? `@${u.telegramUsername}` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Rol',
      dataIndex: 'roleName',
      key: 'roleName',
      render: (role: string) => <Tag>{roleLabel(role)}</Tag>,
    },
    {
      title: 'Holat',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Tag color={status === 'ACTIVE' ? 'success' : 'warning'}>{userRoleStatusLabel(status)}</Tag>
      ),
    },
    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      render: (_, u) => (
        <Space size="small" wrap>
          <Button
            size="small"
            danger={u.status === 'ACTIVE'}
            onClick={() => onToggleStatus(u.id, u.status)}
          >
            {u.status === 'ACTIVE' ? 'Bloklash' : 'Faollashtirish'}
          </Button>
          {REVERTIBLE_ROLES.has(u.roleName) && (
            <Tooltip title="Mijozga qaytarish">
              <Button
                size="small"
                icon={<UserMinus size={14} />}
                onClick={() => onRevertToCustomer(u.id)}
              />
            </Tooltip>
          )}
          <Tooltip title="O'chirish">
            <Button
              size="small"
              danger
              icon={<Trash2 size={14} />}
              onClick={() => onDelete(u.userId)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <DataTable
      title="Foydalanuvchilar rollari"
      query={query}
      columns={columns}
      searchPlaceholder="Ism yoki Telegram username"
      filters={
        <>
          <Select
            allowClear
            placeholder="Rol"
            style={{ width: 160 }}
            value={query.params.filters.roleName}
            onChange={(v) => query.setFilter('roleName', v)}
            /* Super admin faqat mahalla ichidagi rollarni ko'radi —
               ADMIN va SUPER_ADMIN bu ro'yxatda ataylab yo'q. */
            options={[
              { value: 'CUSTOMER', label: ROLE_LABEL.CUSTOMER },
              { value: 'STORE_OWNER', label: ROLE_LABEL.STORE_OWNER },
              { value: 'COURIER', label: ROLE_LABEL.COURIER },
            ]}
          />
          <Select
            allowClear
            placeholder="Holat"
            style={{ width: 150 }}
            value={query.params.filters.status}
            onChange={(v) => query.setFilter('status', v)}
            options={[
              { value: 'ACTIVE', label: USER_ROLE_STATUS_LABEL.ACTIVE },
              { value: 'SUSPENDED', label: USER_ROLE_STATUS_LABEL.SUSPENDED },
            ]}
          />
        </>
      }
    />
  );
}
