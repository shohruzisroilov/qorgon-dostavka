import { Input, Button } from 'antd';
import { optionalUzPhoneError } from '@qorgon/shared';
import { PhoneInput } from '../inputs';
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

/** Kuryer qo'shish / tahrirlash oynasi (Ant Design inputlari bilan). */
export function CourierFormModal({ form, setForm, editing, loading, onSubmit, onClose }: Props) {
  /*
    Noto'g'ri raqam bilan saqlashga yo'l qo'ymaymiz.

    Kuryer raqami shunchaki ma'lumot emas: `claimByPhone` aynan shu
    raqam orqali odamni kuryer roliga bog'laydi. Soxta raqam yozilsa,
    kuryer ilovada hech qachon o'z rolini olmaydi.
  */
  const phoneError = optionalUzPhoneError(form.phoneNumber);

  return (
    <Modal
      title={editing ? 'Kuryerni tahrirlash' : "Yangi kuryer qo'shish"}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="F.I.SH">
        <Input
          required
          placeholder="Kuryer ism-familiyasi"
          value={form.fullName}
          onChange={(e) => setForm({ ...form, fullName: e.target.value })}
        />
      </Field>

      <Field label="Transport turi">
        <Input
          placeholder="Velosiped, Mashina, Moped..."
          value={form.vehicleType}
          onChange={(e) => setForm({ ...form, vehicleType: e.target.value })}
        />
      </Field>

      <Field label="Telefon raqam" last>
        <PhoneInput
          value={form.phoneNumber}
          onChange={(phoneNumber) => setForm({ ...form, phoneNumber })}
        />
      </Field>

      <Button
        type="primary"
        htmlType="submit"
        loading={loading}
        disabled={Boolean(phoneError)}
        style={{ width: '100%', marginTop: 8 }}
      >
        {editing ? 'Saqlash' : "Qo'shish"}
      </Button>
    </Modal>
  );
}
