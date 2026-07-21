import { Input, Button } from 'antd';
import { Field, Modal } from '../ui';
import type { NeighborhoodForm } from '../../form-types';

interface Props {
  form: NeighborhoodForm;
  setForm: (form: NeighborhoodForm) => void;
  editing: boolean;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Mahalla qo'shish / tahrirlash (Ant Design inputlari bilan).
 */
export function NeighborhoodFormModal({
  form,
  setForm,
  editing,
  loading,
  onSubmit,
  onClose,
}: Props) {
  return (
    <Modal
      title={editing ? 'Mahallani tahrirlash' : "Yangi mahalla qo'shish"}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="Nomi">
        <Input
          required
          placeholder="Mahalla nomini kiriting"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>

      <Field label="Viloyat / Tuman (Region)" last>
        <Input
          placeholder="Masalan: Toshkent sh., Chilonzor t."
          value={form.region}
          onChange={(e) => setForm({ ...form, region: e.target.value })}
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
