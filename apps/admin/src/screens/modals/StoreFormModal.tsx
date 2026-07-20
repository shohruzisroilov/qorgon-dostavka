import { Field, Modal } from '../ui';
import type { StoreForm } from '../../form-types';

interface Props {
  form: StoreForm;
  setForm: (form: StoreForm) => void;
  /** Tahrirlash rejimi — sarlavha va matn shunga qarab o'zgaradi. */
  editing: boolean;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Do'kon qo'shish / tahrirlash oynasi.
 *
 * Mahalla (`neighborhoodId`) bu yerda so'ralmaydi: SUPER_ADMIN faqat
 * o'z mahallasini boshqaradi, shuning uchun u `useAdminData` da
 * avtomatik qo'yiladi.
 */
export function StoreFormModal({ form, setForm, editing, loading, onSubmit, onClose }: Props) {
  return (
    <Modal
      title={editing ? "Do'konni tahrirlash" : "Yangi do'kon qo'shish"}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="Nomi">
        <input
          type="text"
          className="input-glass"
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>

      <Field label="Kategoriya">
        <input
          type="text"
          className="input-glass"
          placeholder="Masalan: Oziq-ovqat"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
        />
      </Field>

      <Field label="Telefon raqam">
        <input
          type="text"
          className="input-glass"
          placeholder="Masalan: +998901234567"
          value={form.phoneNumber}
          onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
        />
      </Field>

      <Field label="Manzil" last>
        <input
          type="text"
          className="input-glass"
          placeholder="Batafsil manzil"
          value={form.address}
          onChange={(e) => setForm({ ...form, address: e.target.value })}
        />
      </Field>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading ? 'Saqlanmoqda...' : 'Saqlash'}
      </button>
    </Modal>
  );
}
