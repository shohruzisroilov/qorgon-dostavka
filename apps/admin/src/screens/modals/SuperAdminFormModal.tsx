import { Field, Modal } from '../ui';
import type { SuperAdminForm } from '../../form-types';
import type { Neighborhood } from '../admin-types';

interface Props {
  form: SuperAdminForm;
  setForm: (form: SuperAdminForm) => void;
  neighborhoods: Neighborhood[];
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Foydalanuvchini mahallaga SUPER_ADMIN qilib tayinlash.
 *
 * Foydalanuvchi UUID bo'yicha kiritiladi — ro'yxatdan tanlash emas.
 * Bu ataylab noqulay: SUPER_ADMIN o'z mahallasidagi barcha do'kon,
 * kuryer va balanslarni boshqaradi, shuning uchun tasodifiy bosish
 * bilan tayinlab qo'yish mumkin bo'lmasligi kerak. UUID'ni
 * "Foydalanuvchilar" tab'idan olish mumkin.
 */
export function SuperAdminFormModal({
  form,
  setForm,
  neighborhoods,
  loading,
  onSubmit,
  onClose,
}: Props) {
  return (
    <Modal title="Super Admin tayinlash" onClose={onClose} onSubmit={onSubmit}>
      <Field label="Foydalanuvchi ID (User UUID)">
        <input
          type="text"
          className="input-glass"
          placeholder="Foydalanuvchi UUID kodi"
          required
          value={form.userId}
          onChange={(e) => setForm({ ...form, userId: e.target.value })}
        />
      </Field>

      <Field label="Mahalla" last>
        <select
          className="input-glass"
          required
          value={form.neighborhoodId}
          onChange={(e) => setForm({ ...form, neighborhoodId: e.target.value })}
        >
          <option value="">Mahallani tanlang</option>
          {neighborhoods.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </select>
      </Field>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading ? 'Tayinlanmoqda...' : 'Tayinlash'}
      </button>
    </Modal>
  );
}
