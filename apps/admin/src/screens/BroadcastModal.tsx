import React, { useState } from 'react';
import { App, Modal, Form, Input, Select, Button } from 'antd';
import { Megaphone } from 'lucide-react';

const IconSend = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
);

interface BroadcastModalProps {
  visible: boolean;
  onClose: () => void;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  neighborhoods?: Array<{ id: string; name: string }>;
  isSuperAdmin?: boolean;
}

export const BroadcastModal: React.FC<BroadcastModalProps> = ({
  visible,
  onClose,
  apiFetch,
  neighborhoods = [],
  isSuperAdmin = false,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  // Kontekst versiyasi — toast qorong'u mavzuda chiqsin (App.tsx izohi).
  const { message } = App.useApp();

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);

      const res = await apiFetch('/admin/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      if (res?.data) {
        message.success(
          `E'lon ${res.data.sentCount} ta foydalanuvchiga Telegram Push orqali muvaffaqiyatli yuborildi!`,
        );
        form.resetFields();
        onClose();
      }
    } catch (err: any) {
      message.error(err.message || 'E\'lon yuborishda xatolik yuz berdi');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={
        <span style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
          <Megaphone size={18} strokeWidth={2} aria-hidden style={{ color: 'var(--brand)' }} />
          Ommaviy xabar yuborish
        </span>
      }
      open={visible}
      onCancel={onClose}
      footer={[
        <Button key="back" onClick={onClose}>
          Bekor qilish
        </Button>,
        <Button
          key="submit"
          type="primary"
          icon={<IconSend />}
          loading={loading}
          onClick={handleSubmit}
          style={{ background: 'var(--brand-gradient)' }}
        >
          Yuborish
        </Button>,
      ]}
      destroyOnClose
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ targetRole: 'ALL' }}
        style={{ marginTop: 16 }}
      >
        <Form.Item
          name="targetRole"
          label="Auditoriya (Kimlarga yuborilsin?)"
          rules={[{ required: true, message: 'Auditoriyani tanlang' }]}
        >
          <Select size="large">
            <Select.Option value="ALL">Barcha foydalanuvchilar (Hammasiga)</Select.Option>
            <Select.Option value="STORE_OWNER">Faqat Do'kon egalari</Select.Option>
            <Select.Option value="COURIER">Faqat Kuryerlar</Select.Option>
            <Select.Option value="CUSTOMER">Faqat Mijozlar</Select.Option>
          </Select>
        </Form.Item>

        {!isSuperAdmin && neighborhoods.length > 0 && (
          <Form.Item name="neighborhoodId" label="Mahalla bo'yicha filtr (ixtiyoriy)">
            <Select size="large" allowClear placeholder="Barcha mahallalar uchun bo'sh qoldiring">
              {neighborhoods.map((n) => (
                <Select.Option key={n.id} value={n.id}>
                  {n.name}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
        )}

        <Form.Item
          name="message"
          label="Xabar matni"
          rules={[
            { required: true, message: 'Xabar matnini kiriting' },
            { min: 3, message: 'Kamida 3 ta belgi yozing' },
          ]}
        >
          <Input.TextArea
            rows={4}
            placeholder="E'lon matnini kiriting (masalan: Bugun profilaktika munosabati bilan do'konlar soat 22:00 da yopiladi)..."
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};
