import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Table, Tag, Typography } from 'antd';

/**
 * "Bu odamlarga bot xabari yetib bormayapti" ogohlantirishi.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu admin panelida turishi shart
 *
 *  Do'konchi botni bloklab qo'ysa, tizim tashqaridan mutlaqo sog'lom
 *  ko'rinadi: buyurtma yaratiladi, hodisa chiqadi, jurnalda xato yo'q.
 *  Faqat do'konchining telefoni jim turadi va buyurtma javobsiz
 *  qoladi. Do'konchi "signal chalinmadi" deydi, admin "yubordik" deydi
 *  — ikkalasi ham haq, lekin sabab hech kimga ko'rinmaydi.
 *
 *  Bu ro'yxat o'sha ko'rinmas holatni ish qilib qo'yadi: telefon qilib
 *  "botni blokdan chiqaring" deyish mumkin. Ro'yxat bo'sh bo'lsa —
 *  hech narsa ko'rsatilmaydi, ya'ni odatiy holatda panel shovqinsiz.
 * ══════════════════════════════════════════════════════════════════════
 */

interface UnreachableUser {
  userId: string;
  fullName: string;
  phoneNumber: string | null;
  telegramUsername: string | null;
  role: string | null;
  storeName: string | null;
  courierName: string | null;
  neighborhoodName: string | null;
  unreachableAt: string;
  reason: string | null;
}

const ROLE_LABEL: Record<string, string> = {
  CUSTOMER: 'Mijoz',
  STORE_OWNER: "Do'kon egasi",
  COURIER: 'Kuryer',
  SUPER_ADMIN: 'Mahalla admini',
  ADMIN: 'Admin',
};

/** Do'konchi va kuryer eng muhimi — ular push'ga qarab ishlaydi. */
const CRITICAL_ROLES = new Set(['STORE_OWNER', 'COURIER']);

export const TelegramHealthAlert: React.FC<{
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
}> = ({ apiFetch }) => {
  const { data } = useQuery<UnreachableUser[]>({
    queryKey: ['telegram-unreachable'],
    queryFn: async () => {
      const res = await apiFetch('/admin/telegram/unreachable');
      return res.data ?? [];
    },
    // Holat sekin o'zgaradi (odam botni blokdan chiqarishi kerak) —
    // tez-tez so'rashning ma'nosi yo'q.
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  const items = data ?? [];
  if (items.length === 0) return null;

  const criticalCount = items.filter((u) => u.role && CRITICAL_ROLES.has(u.role)).length;

  return (
    <Alert
      type={criticalCount > 0 ? 'error' : 'warning'}
      showIcon
      style={{ marginBottom: 16 }}
      message={
        criticalCount > 0
          ? `${criticalCount} ta do'kon/kuryer bot xabarlarini OLMAYAPTI`
          : `${items.length} ta foydalanuvchi bot xabarlarini olmayapti`
      }
      description={
        <div>
          <Typography.Paragraph style={{ marginBottom: 12 }}>
            Bu odamlar botni bloklagan yoki hech qachon <code>/start</code> bosmagan. Ularga
            yangi buyurtma bildirishnomasi <b>yetib bormaydi</b> — telefon qilib botni
            blokdan chiqarishni so'rang.
          </Typography.Paragraph>

          <Table<UnreachableUser>
            size="small"
            rowKey="userId"
            dataSource={items}
            pagination={items.length > 10 ? { pageSize: 10 } : false}
            columns={[
              {
                title: 'Kim',
                key: 'who',
                render: (_, u) => (
                  <span>
                    <b>{u.storeName ?? u.courierName ?? u.fullName}</b>
                    {u.role && (
                      <Tag
                        color={CRITICAL_ROLES.has(u.role) ? 'red' : 'default'}
                        style={{ marginLeft: 8 }}
                      >
                        {ROLE_LABEL[u.role] ?? u.role}
                      </Tag>
                    )}
                  </span>
                ),
              },
              {
                title: 'Telefon',
                dataIndex: 'phoneNumber',
                key: 'phone',
                render: (phone: string | null) =>
                  phone ? <a href={`tel:${phone}`}>{phone}</a> : '—',
              },
              {
                title: 'Qachondan beri',
                dataIndex: 'unreachableAt',
                key: 'since',
                render: (iso: string) => new Date(iso).toLocaleString('uz-UZ'),
              },
              {
                title: 'Sabab',
                dataIndex: 'reason',
                key: 'reason',
                render: (reason: string | null) => reason ?? '—',
              },
            ]}
          />
        </div>
      }
    />
  );
};
