import { useState, useEffect } from 'react';
import { Select, Input, Button } from 'antd';
import { Field, Modal } from '../ui';
import type { SuperAdminForm } from '../../form-types';
import type { Neighborhood } from '../admin-types';

interface Props {
  form: SuperAdminForm;
  setForm: (form: SuperAdminForm) => void;
  neighborhoods: Neighborhood[];
  /** `true` — mavjud hisobni tahrirlaymiz, yangisini yaratmaymiz. */
  editing: boolean;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

// Kirill harflarini lotinchaga o'tkazish xaritasi
const cyrillicToLatin: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya', ғ: 'g', қ: 'q', ҳ: 'h', ў: 'o'
};

function transliterate(text: string): string {
  return text
    .toLowerCase()
    .split('')
    .map(char => cyrillicToLatin[char] || char)
    .join('');
}

function slugify(text: string): string {
  const latin = transliterate(text);
  return latin
    .replace(/o['`’‘]/g, 'o')
    .replace(/g['`’‘]/g, 'g')
    .replace(/[^a-z0-9]/g, '');
}

function generateUsername(firstName: string, lastName: string): string {
  const f = slugify(firstName);
  const l = slugify(lastName);
  if (f && l) return `${f}.${l}`;
  return f || l || '';
}

/**
 * SUPER_ADMIN hisobini yaratish yoki tahrirlash.
 *
 * Yaratishda ism va familiya kiritilganda login avtomatik
 * generatsiya qilinadi. TAHRIRLASHDA bu o'chiriladi: mavjud login
 * odam allaqachon foydalanadigan narsa, uni ism o'zgargani uchun
 * jimgina almashtirib yuborish — kirishni buzish demak.
 */
export function SuperAdminFormModal({
  form,
  setForm,
  neighborhoods,
  editing,
  loading,
  onSubmit,
  onClose,
}: Props) {
  // Tahrirlashda login HECH QACHON avtomatik yozilmaydi.
  const [isManuallyEdited, setIsManuallyEdited] = useState(editing);

  // Agar login maydoni tozalansa, avtomatik yaratish rejimiga qaytamiz.
  useEffect(() => {
    if (form.username === '' && !editing) {
      setIsManuallyEdited(false);
    }
  }, [form.username, editing]);

  const handleNameChange = (fields: Partial<SuperAdminForm>) => {
    const updatedForm = { ...form, ...fields };
    if (!isManuallyEdited && !editing) {
      updatedForm.username = generateUsername(updatedForm.firstName, updatedForm.lastName);
    }
    setForm(updatedForm);
  };

  return (
    <Modal
      title={editing ? 'Super Adminni tahrirlash' : 'Yangi Super Admin yaratish'}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="Ism">
        <Input
          required
          placeholder="Ismni kiriting"
          value={form.firstName}
          onChange={(e) => handleNameChange({ firstName: e.target.value })}
        />
      </Field>

      <Field label="Familiya">
        <Input
          placeholder="Familiyani kiriting (ixtiyoriy)"
          value={form.lastName}
          onChange={(e) => handleNameChange({ lastName: e.target.value })}
        />
      </Field>

      <Field label="Login (Username)">
        <Input
          required
          // Brauzer parol menejeri kirgan admin loginini ("admin") shu
          // maydonga avtomatik solib qo'ymasligi uchun — bu YANGI hisob
          // yaratish formasi, kirish formasi emas.
          autoComplete="off"
          placeholder="Login kiriting (kamida 3 belgi)"
          value={form.username}
          onChange={(e) => {
            setIsManuallyEdited(true);
            setForm({ ...form, username: e.target.value });
          }}
        />
      </Field>

      {/*
        Tahrirlashda parol IXTIYORIY. Bo'sh qoldirilsa server uni
        umuman tegmaydi — bu "parolni o'chirish" degani emas.
      */}
      <Field label={editing ? 'Yangi parol (ixtiyoriy)' : 'Parol'}>
        <Input.Password
          required={!editing}
          // `new-password` — brauzerga "bu yangi parol maydoni" deb
          // aytadi va saqlangan admin parolini avtomatik solmaydi.
          autoComplete="new-password"
          placeholder={
            editing
              ? 'Bo\'sh qoldirilsa parol o\'zgarmaydi'
              : 'Parol kiriting (kamida 10 belgi)'
          }
          value={form.password || ''}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
      </Field>

      <Field label="Mahalla" last>
        <Select
          value={form.neighborhoodId || undefined}
          onChange={(v) => setForm({ ...form, neighborhoodId: v })}
          placeholder="Mahallani tanlang"
          style={{ width: '100%' }}
          options={neighborhoods.map((n) => ({
            value: n.id,
            label: n.name
          }))}
        />
      </Field>

      <Button
        type="primary"
        htmlType="submit"
        loading={loading}
        style={{ width: '100%', marginTop: 8 }}
      >
        {editing ? 'Saqlash' : 'Yaratish'}
      </Button>
    </Modal>
  );
}
