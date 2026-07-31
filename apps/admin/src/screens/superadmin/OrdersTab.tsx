import { useState } from 'react';
import { Button, Form, Input, Modal, Select, Tag, Typography } from 'antd';
import type { TableProps } from 'antd';
import { ORDER_STATUS_LABEL, formatPhone, orderStatusLabel } from '@qorgon/shared';
import { DataTable } from '../DataTable';
import type { TableQuery } from '../../useTableQuery';
import type { AdminOrder } from '../admin-types';

interface Props {
  query: TableQuery<AdminOrder>;
  loading: boolean;
  onCancel: (orderId: string, reason: string) => void;
}

/** Tugagan buyurtmani bekor qilib bo'lmaydi — tugma ham ko'rsatilmaydi. */
const TERMINAL_STATUSES = ['COMPLETED', 'CANCELLED'];

const STATUS_COLOR: Record<string, string> = {
  COMPLETED: 'success',
  CANCELLED: 'error',
  WAITING_FOR_STORE: 'warning',
  IN_PROGRESS: 'processing',
};

/* Yorliqlar bu yerda TAKRORLANMAYDI — `@qorgon/shared` dagi
   `ORDER_STATUS_LABEL` yagona manba. Ilgari xuddi shu jadval shu faylda
   ham, `@qorgon/design/order.tsx` da ham alohida yozilgan edi. */

/**
 * Holat filtri variantlari.
 *
 * `NEW` ataylab yo'q: u bir lahzalik boshlang'ich holat va buyurtma
 * darhol `WAITING_FOR_STORE` ga o'tadi, ya'ni u bo'yicha filtrlash
 * amalda doim bo'sh ro'yxat beradi.
 */
const STATUS_FILTER_OPTIONS = (
  Object.keys(ORDER_STATUS_LABEL) as (keyof typeof ORDER_STATUS_LABEL)[]
)
  .filter((s) => s !== 'NEW')
  .map((value) => ({ value, label: ORDER_STATUS_LABEL[value] }));

/**
 * Mahalladagi buyurtmalar.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bekor qilish AntD `Modal` orqali
 *
 *  Ilgari sabab brauzerning `prompt()` oynasi bilan so'ralardi. U
 *  ba'zi muhitlarda umuman ochilmaydi va darhol `null` qaytaradi —
 *  admin tugmani bosadi, hech narsa sodir bo'lmaydi va sababi ham
 *  ko'rinmaydi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function OrdersTab({ query, loading, onCancel }: Props) {
  const [cancelling, setCancelling] = useState<AdminOrder | null>(null);
  const [form] = Form.useForm<{ reason: string }>();

  const submitCancel = async () => {
    const values = await form.validateFields();
    if (!cancelling) return;
    onCancel(cancelling.id, values.reason);
    setCancelling(null);
    form.resetFields();
  };

  const columns: TableProps<AdminOrder>['columns'] = [
    {
      title: 'Kod',
      dataIndex: 'orderCode',
      key: 'orderCode',
      render: (code: string) => <Typography.Text strong>#{code}</Typography.Text>,
    },
    {
      title: 'Holat',
      dataIndex: 'status',
      key: 'status',
      render: (status: string, order: AdminOrder) => (
        <div>
          <Tag color={STATUS_COLOR[status] ?? 'default'}>{orderStatusLabel(status)}</Tag>
          {status === 'CANCELLED' && order.cancelReason && (
            <div
              style={{
                fontSize: 11,
                color: '#ff4d4f',
                marginTop: 4,
                maxWidth: 180,
                lineHeight: 1.3,
                wordBreak: 'break-word',
              }}
            >
              <strong>Sabab:</strong> {order.cancelReason}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Mijoz',
      dataIndex: 'customerName',
      key: 'customerName',
      render: (name: string | null, order) =>
        name || order.customerPhone ? (
          <div>
            <div>{name || <span style={{ opacity: 0.5 }}>Ismi yo'q</span>}</div>
            {order.customerPhone && (
              <a href={`tel:${order.customerPhone}`} style={{ fontSize: 12 }}>
                {formatPhone(order.customerPhone)}
              </a>
            )}
          </div>
        ) : (
          <span style={{ opacity: 0.5 }}>—</span>
        ),
    },
    {
      title: "Do'kon",
      dataIndex: 'storeName',
      key: 'storeName',
      render: (v: string | null) => v ?? <span style={{ opacity: 0.5 }}>—</span>,
    },
    {
      title: 'Kuryer',
      dataIndex: 'courierName',
      key: 'courierName',
      render: (v: string | null) => v ?? <span style={{ opacity: 0.5 }}>biriktirilmagan</span>,
    },
    {
      title: 'Manzil',
      dataIndex: 'deliveryAddress',
      key: 'deliveryAddress',
      render: (v: string | null) => v ?? <span style={{ opacity: 0.5 }}>—</span>,
    },
    {
      title: 'Amallar',
      key: 'actions',
      fixed: 'right',
      render: (_, order) =>
        TERMINAL_STATUSES.includes(order.status) ? null : (
          <Button size="small" danger onClick={() => setCancelling(order)}>
            Bekor qilish
          </Button>
        ),
    },
  ];

  return (
    <>
      <DataTable
        title="Buyurtmalar"
        query={query}
        columns={columns}
        searchPlaceholder="Kod, mijoz ismi yoki telefoni"
        filters={
          <Select
            allowClear
            placeholder="Holat"
            style={{ width: 200 }}
            value={query.params.filters.status}
            onChange={(v) => query.setFilter('status', v)}
            /* Filtr yorlig'i jadval yorlig'i bilan BIR XIL manbadan
               keladi. Ilgari ular qo'lda yozilgan va ajralib ketgan edi:
               filtrda "Do'kon kutmoqda", jadvalda esa "Do'kon javobi
               kutilmoqda" — bitta ekranda bitta status ikki xil nomda. */
            options={STATUS_FILTER_OPTIONS}
          />
        }
      />

      <Modal
        title={cancelling ? `#${cancelling.orderCode} — buyurtmani bekor qilish` : ''}
        open={Boolean(cancelling)}
        onCancel={() => {
          setCancelling(null);
          form.resetFields();
        }}
        onOk={submitCancel}
        okText="Tasdiqlash"
        cancelText="Yopish"
        okButtonProps={{ danger: true, loading }}
        destroyOnHidden
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
          {[
            "Do'konchi so'rovi bo'yicha",
            "Mijoz so'rovi bo'yicha",
            "Do'kon / Kuryer aloqaga chiqmadi",
            "Boshqa sabab",
          ].map((preset) => (
            <Tag
              key={preset}
              color="blue"
              style={{ cursor: 'pointer', padding: '4px 8px' }}
              onClick={() => form.setFieldsValue({ reason: preset })}
            >
              {preset}
            </Tag>
          ))}
        </div>
        <Form form={form} layout="vertical">
          <Form.Item
            name="reason"
            label="Bekor qilish sababi"
            rules={[{ required: true, message: 'Sababni tanlang yoki yozing' }]}
          >
            <Input placeholder="Masalan: Do'kon javob bermadi" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
