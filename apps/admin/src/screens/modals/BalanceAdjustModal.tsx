import { Select, Input, Button } from 'antd';
import { MoneyInput } from '../inputs';
import { Field, Modal } from '../ui';
import type { BalanceForm } from '../../form-types';
import type { BalanceTarget } from '../admin-types';

interface Props {
  target: BalanceTarget;
  form: BalanceForm;
  setForm: (form: BalanceForm) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Do'kon yoki kuryer balansini qo'lda o'zgartirish (Ant Design komponentlari bilan).
 */
export function BalanceAdjustModal({ target, form, setForm, loading, onSubmit, onClose }: Props) {
  return (
    <Modal title="Balansni o'zgartirish" onClose={onClose} onSubmit={onSubmit}>
      <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.45)', marginBottom: '16px' }}>
        Ega: <strong style={{ color: '#e4e4e7' }}>{target.ownerName}</strong>
      </p>

      <Field label="Summa">
        <MoneyInput
          required
          placeholder="Summani kiriting"
          value={form.amount}
          onChange={(amount) => setForm({ ...form, amount })}
        />
      </Field>

      <Field label="Yo'nalish">
        <Select
          value={form.direction}
          onChange={(v) => setForm({ ...form, direction: v })}
          style={{ width: '100%' }}
          options={[
            { value: 'CREDIT', label: "Qo'shish (Credit)" },
            { value: 'DEBIT', label: "Yechish (Debit)" }
          ]}
        />
      </Field>

      <Field label="Tranzaksiya turi">
        <Select
          value={form.type}
          onChange={(v) => setForm({ ...form, type: v })}
          style={{ width: '100%' }}
          options={[
            { value: 'ADMIN_ADJUSTMENT', label: "Admin tomonidan o'zgartirish" },
            { value: 'CREDIT', label: 'Kredit (Credit)' },
            { value: 'DEBIT', label: 'Debet (Debit)' }
          ]}
        />
      </Field>

      <Field label="Izoh" last>
        <Input
          placeholder="Izoh kiriting (ixtiyoriy)"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
        />
      </Field>

      <Button
        type="primary"
        htmlType="submit"
        loading={loading}
        style={{ width: '100%', marginTop: 8 }}
      >
        Tasdiqlash
      </Button>
    </Modal>
  );
}
