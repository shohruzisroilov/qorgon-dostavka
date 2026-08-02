import { useEffect, useRef, useState } from 'react';
import { App, Input, Button } from 'antd';
import { optionalUzPhoneError } from '@qorgon/shared';
import { ImagePlus, X } from 'lucide-react';
import { PhoneInput } from '../inputs';
import { Field, Modal } from '../ui';
import type { StoreForm } from '../../form-types';
import { resolveImageUrl } from '../../image-url';

const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MB — serverdagi chegara bilan bir xil.
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface Props {
  form: StoreForm;
  setForm: (form: StoreForm) => void;
  editing: boolean;
  loading: boolean;
  imageFile: File | null;
  onImageFileChange: (file: File | null) => void;
  /** Tahrirlashda serverda allaqachon turgan rasm — yangisi tanlanmasa shu ko'rsatiladi. */
  existingImageUrl?: string | null;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

/**
 * Do'kon qo'shish / tahrirlash oynasi (Ant Design inputlari bilan).
 *
 * Rasm DARHOL yuklanmaydi — fayl faqat tanlanadi va forma
 * yuborilganda (do'kon yaratilgan/yangilangandan KEYIN, chunki
 * yuklash endpoint'i do'kon ID'sini talab qiladi) ko'tariladi.
 * Shuning uchun bu yerda faqat client tomoni tekshiruvi (format,
 * 1 MB) va tanlangan faylning ko'rinishi bor.
 */
export function StoreFormModal({
  form,
  setForm,
  editing,
  loading,
  imageFile,
  onImageFileChange,
  existingImageUrl,
  onSubmit,
  onClose,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // Kontekst versiyasi — validatsiya toast'i qorong'u mavzuda chiqsin.
  const { message } = App.useApp();

  // Tanlangan fayl uchun ko'rinish — eskisi almashtirilganda tozalanadi
  // (aks holda brauzer xotirasida ishlatilmagan URL osilib qoladi).
  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const displayUrl = previewUrl ?? resolveImageUrl(existingImageUrl);

  // Telefon ixtiyoriy, lekin kiritilgan bo'lsa haqiqiy bo'lishi shart:
  // mijoz do'konga aynan shu raqam orqali qo'ng'iroq qiladi.
  const phoneError = optionalUzPhoneError(form.phoneNumber);

  const handleFileSelect = (file: File | undefined) => {
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      message.error('Faqat JPEG, PNG yoki WEBP formatdagi rasm yuklash mumkin');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      message.error("Rasm hajmi 1 MB dan oshmasligi kerak");
      return;
    }

    onImageFileChange(file);
  };

  return (
    <Modal
      title={editing ? "Do'konni tahrirlash" : "Yangi do'kon qo'shish"}
      onClose={onClose}
      onSubmit={onSubmit}
    >
      <Field label="Rasm">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 10,
              overflow: 'hidden',
              background: 'rgba(148, 163, 184, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              border: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            {displayUrl ? (
              <img src={displayUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <ImagePlus size={22} style={{ opacity: 0.4 }} />
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: 'none' }}
              onChange={(e) => handleFileSelect(e.target.files?.[0])}
            />
            <Button size="small" onClick={() => fileInputRef.current?.click()}>
              {displayUrl ? 'Rasmni almashtirish' : 'Rasm tanlash'}
            </Button>
            {imageFile && (
              <Button
                size="small"
                type="text"
                danger
                icon={<X size={14} />}
                onClick={() => {
                  onImageFileChange(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              >
                Bekor qilish
              </Button>
            )}
            <span style={{ fontSize: 12, opacity: 0.5 }}>JPEG/PNG/WEBP, max 1 MB</span>
          </div>
        </div>
      </Field>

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

      {/*
        Do'konga xos komissiya. Bo'sh qoldirilsa mahalla tarifi
        ishlaydi — shuning uchun bu maydon MAJBURIY EMAS va bo'sh
        qiymat "o'chirish" ma'nosini bildiradi (server uni `null`
        deb yozadi). Placeholder aynan shu xatti-harakatni aytadi,
        aks holda admin bo'sh maydonni "0 so'm" deb tushunib qolardi.
      */}
      <Field label="Komissiya" last>
        <Input
          inputMode="numeric"
          placeholder="Bo'sh — mahalla tarifi"
          value={form.commissionAmount}
          // Faqat raqam: server ham `^\d+$` kutadi, xatoni forma
          // yuborilgunicha emas, yozish paytida to'sgan ma'qul.
          onChange={(e) =>
            setForm({ ...form, commissionAmount: e.target.value.replace(/\D/g, '') })
          }
          suffix={<span style={{ fontSize: 12, opacity: 0.5 }}>so'm</span>}
        />
        <div style={{ fontSize: 12, opacity: 0.55, marginTop: 6 }}>
          Har bir yetkazilgan buyurtma uchun shu do'kon balansidan yechiladi.
          Bo'sh qoldirsangiz — mahalla uchun belgilangan umumiy komissiya.
        </div>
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
