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
 * Do'kon yoki kuryer balansini qo'lda o'zgartirish.
 *
 * DIQQAT: bu amal pul harakati — orqaga qaytarilmaydi va audit
 * jurnaliga yoziladi. Shuning uchun egasining ismi oynada ochiq
 * ko'rsatiladi: noto'g'ri qatorga bosib, boshqa odamning balansini
 * o'zgartirib yuborish oson.
 */
export function BalanceAdjustModal({ target, form, setForm, loading, onSubmit, onClose }: Props) {
  return (
    <Modal title="Balansni o'zgartirish" onClose={onClose} onSubmit={onSubmit}>
      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
        Ega: <strong>{target.ownerName}</strong>
      </p>

      <Field label="Summa (so'm)">
        <input
          type="number"
          className="input-glass"
          required
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
        />
      </Field>

      <Field label="Yo'nalish">
        <select
          className="input-glass"
          value={form.direction}
          onChange={(e) => setForm({ ...form, direction: e.target.value })}
        >
          <option value="CREDIT">Qo'shish (Credit)</option>
          <option value="DEBIT">Yechish (Debit)</option>
        </select>
      </Field>

      <Field label="Tranzaksiya turi">
        <select
          className="input-glass"
          value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value })}
        >
          <option value="ADMIN_ADJUSTMENT">Admin tomonidan o'zgartirish</option>
          <option value="CREDIT">Kredit (Credit)</option>
          <option value="DEBIT">Debet (Debit)</option>
        </select>
      </Field>

      <Field label="Izoh" last>
        <input
          type="text"
          className="input-glass"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
        />
      </Field>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading ? "O'zgartirilmoqda..." : 'Tasdiqlash'}
      </button>
    </Modal>
  );
}
