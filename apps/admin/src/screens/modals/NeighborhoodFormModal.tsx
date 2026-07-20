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
 * Mahalla qo'shish / tahrirlash (faqat global ADMIN).
 *
 * Markaz koordinatasi va radius yetkazib berish hududini belgilaydi —
 * mijoz buyurtma berganda manzil shu doira ichida bo'lishi tekshiriladi.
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
        <input
          type="text"
          className="input-glass"
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </Field>

      <Field label="Viloyat / Tuman (Region)">
        <input
          type="text"
          className="input-glass"
          value={form.region}
          onChange={(e) => setForm({ ...form, region: e.target.value })}
        />
      </Field>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
        <div>
          <label className="input-label">Kenglik (Lat)</label>
          <input
            type="text"
            className="input-glass"
            placeholder="41.311081"
            value={form.centerLat}
            onChange={(e) => setForm({ ...form, centerLat: e.target.value })}
          />
        </div>
        <div>
          <label className="input-label">Uzunlik (Lng)</label>
          <input
            type="text"
            className="input-glass"
            placeholder="69.240562"
            value={form.centerLng}
            onChange={(e) => setForm({ ...form, centerLng: e.target.value })}
          />
        </div>
      </div>

      <Field label="Radius (metrda)" last>
        <input
          type="number"
          className="input-glass"
          value={form.radiusMeters}
          onChange={(e) => setForm({ ...form, radiusMeters: Number(e.target.value) })}
        />
      </Field>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading ? 'Saqlanmoqda...' : 'Saqlash'}
      </button>
    </Modal>
  );
}
