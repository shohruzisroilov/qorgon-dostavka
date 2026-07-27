import { App, Button, Space, Tag, Tooltip, Input } from 'antd';
import type { TableProps } from 'antd';
import { ShieldAlert, ShieldCheck, Key, Trash2 } from 'lucide-react';
import { formatPhone, roleLabel } from '@qorgon/shared';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { GlobalUser } from '../admin-types';

interface Props {
  query: TableQuery<GlobalUser>;
  onToggleBlock: (userId: string, isBlocked: boolean) => void;
  onResetPassword: (userId: string, password: string) => void;
  onDelete: (userId: string) => void;
}

export function AllUsersTab({ query, onToggleBlock, onResetPassword, onDelete }: Props) {
  // Statik `Modal`/`message` o'rniga kontekst versiyasi — aks holda
  // oynalar va toast'lar ConfigProvider qorong'u mavzusini KO'RMAY,
  // oq uslubda chiqadi (qarang: App.tsx izohi).
  const { modal, message } = App.useApp();

  const handleResetPasswordClick = (user: GlobalUser) => {
    let passwordVal = '';
    modal.confirm({
      title: `${user.firstName} uchun parolni o'zgartirish`,
      content: (
        <div style={{ marginTop: 16 }}>
          <p>Yangi parolni kiriting (kamida 6 ta belgi):</p>
          <Input.Password
            placeholder="Yangi parol"
            onChange={(e) => {
              passwordVal = e.target.value;
            }}
          />
        </div>
      ),
      okText: 'Saqlash',
      cancelText: 'Bekor qilish',
      onOk: async () => {
        if (!passwordVal || passwordVal.trim().length < 6) {
          message.error("Parol kamida 6 ta belgidan iborat bo'lishi kerak!");
          return Promise.reject();
        }
        try {
          await onResetPassword(user.id, passwordVal.trim());
          message.success("Parol muvaffaqiyatli o'zgartirildi!");
        } catch {
          // Xatolik allaqachon useAdminData.ts da ko'rsatiladi
        }
      },
    });
  };

  const columns: TableProps<GlobalUser>['columns'] = [
    {
      title: 'F.I.SH',
      key: 'fullName',
      render: (_, user) => (
        <div>
          <div style={{ fontWeight: 600 }}>
            {`${user.firstName} ${user.lastName ?? ''}`.trim()}
          </div>
          <div style={{ fontSize: 12, opacity: 0.6 }}>
            ID: {user.id}
          </div>
        </div>
      ),
    },
    {
      title: 'Login (Username)',
      dataIndex: 'username',
      key: 'username',
      render: (v: string | null) =>
        v ? (
          <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13, fontWeight: 600 }}>
            {v}
          </span>
        ) : (
          <span style={{ opacity: 0.5 }}>— (Telegram orqali)</span>
        ),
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
      title: 'Telegram',
      dataIndex: 'telegramUsername',
      key: 'telegramUsername',
      render: (v: string | null) =>
        v ? (
          <a href={`https://t.me/${v}`} target="_blank" rel="noreferrer">
            @{v}
          </a>
        ) : (
          <span style={{ opacity: 0.5 }}>—</span>
        ),
    },
    {
      title: 'Rol / Mahalla',
      key: 'role',
      render: (_, user) => {
        if (!user.role) return <Tag color="blue">MIJOZ (Rolsiz)</Tag>;
        return (
          <Space direction="vertical" size={2} style={{ display: 'flex' }}>
            <Tag color="purple">{roleLabel(user.role.roleName)}</Tag>
            {user.role.neighborhoodName && (
              <span style={{ fontSize: 12, opacity: 0.8 }}>
                {user.role.neighborhoodName}
              </span>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Holat',
      dataIndex: 'isBlocked',
      key: 'isBlocked',
      render: (isBlocked: boolean) => (
        <Tag color={isBlocked ? 'error' : 'success'}>
          {isBlocked ? 'Bloklangan' : 'Faol'}
        </Tag>
      ),
    },
    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      width: 160,
      render: (_, user) => (
        <Space size="small">
          {user.username && (
            <Tooltip title="Parolni tiklash/o'zgartirish">
              <Button
                size="small"
                icon={<Key size={14} />}
                onClick={() => handleResetPasswordClick(user)}
              />
            </Tooltip>
          )}
          <Tooltip title={user.isBlocked ? 'Blokdan chiqarish' : 'Tizimda bloklash'}>
            <Button
              size="small"
              danger={!user.isBlocked}
              icon={user.isBlocked ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
              onClick={() => {
                modal.confirm({
                  title: user.isBlocked ? "Foydalanuvchini faollashtirish" : "Foydalanuvchini bloklash",
                  content: user.isBlocked
                    ? "Ushbu foydalanuvchining blok holatini bekor qilib, tizimga kirishiga ruxsat bermoqchimisiz?"
                    : "Haqiqatan ham ushbu foydalanuvchini butun tizim bo'ylab bloklamoqchimisiz? U ilovaga va panelga kira olmaydi.",
                  okText: user.isBlocked ? 'Ha, faollashtirish' : 'Ha, bloklash',
                  cancelText: 'Bekor qilish',
                  okButtonProps: { danger: !user.isBlocked },
                  onOk: () => onToggleBlock(user.id, !user.isBlocked),
                });
              }}
            />
          </Tooltip>
          <Tooltip title="Butunlay o'chirish">
            <Button
              size="small"
              danger
              icon={<Trash2 size={14} />}
              onClick={() => onDelete(user.id)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <DataTable<GlobalUser>
      title="Tizimdagi barcha foydalanuvchilar"
      query={query}
      columns={columns}
      searchPlaceholder="Ism, login, telefon yoki telegram username"
      rowKey={(row) => row.id}
    />
  );
}
