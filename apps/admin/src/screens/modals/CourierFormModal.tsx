import { Field, Modal } from '../ui';
import type { CourierForm } from '../../form-types';

interface Props {
  form: CourierForm;
  setForm: (form: CourierForm) => void;
  editing: boolean;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/** Kuryer qo'shish / tahrirlash oynasi. */
export function CourierFormModal({ form, setForm, editing, loading, onSubmit, onClose }: Props) {
  return (
    <Modal
      title={editing ? 'Kuryerni tahrirlash' : "Yangi kuryer qo'shish"}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="F.I.SH">
        <input
          type="text"
          className="input-glass"
          required
          value={form.fullName}
          onChange={(e) => setForm({ ...form, fullName: e.target.value })}
        />
      </Field>

      <Field label="Transport turi">
        <input
          type="text"
          className="input-glass"
          placeholder="Velosiped, Mashina, Moped..."
          value={form.vehicleType}
          onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
        />
      </Field>

      <Field label="Telefon raqam" last>
        <input
          type="text"
          className="input-glass"
          placeholder="Masalan: +998907654321"
          value={form.phoneNumber}
          onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
        />
      </Field>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading ? 'Saqlanmoqda...' : 'Saqlash'}
      </button>
    </Modal>
  );
}
