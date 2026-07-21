import { Input, Button } from 'antd';
import { PhoneInput } from '../inputs';
import { Field, Modal } from '../ui';
import type { StoreForm } from '../../form-types';

interface Props {
  form: StoreForm;
  setForm: (form: StoreForm) => void;
  editing: boolean;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Do'kon qo'shish / tahrirlash oynasi (Ant Design inputlari bilan).
 */
export function StoreFormModal({ form, setForm, editing, loading, onSubmit, onClose }: Props) {
  return (
    <Modal
      title={editing ? "Do'konni tahrirlash" : "Yangi do'kon qo'shish"}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="Nomi">
        <Input
          required
          placeholder="Do'kon nomini kiriting"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>

      <Field label="Kategoriya">
        <Input
          placeholder="Masalan: Oziq-ovqat"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
        />
      </Field>

      <Field label="Telefon raqam">
        <PhoneInput
          value={form.phoneNumber}
          onChange={(phoneNumber) => setForm({ ...form, phoneNumber })}
        />
      </Field>

      <Field label="Manzil" last>
        <Input
          placeholder="Batafsil manzil"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
        />
      </Field>

      <Button
        type="primary"
        htmlType="submit"
        loading={loading}
        style={{ width: '100%', marginTop: 8 }}
      >
        {editing ? 'Saqlash' : "Qo'shish"}
      </Button>
    </Modal>
  );
}
