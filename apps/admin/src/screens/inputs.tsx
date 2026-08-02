import { Input } from 'antd';
import {
  CURRENCY_LABEL,
  formatMoneyInput,
  formatPhoneInput,
  onlyDigits,
  optionalUzPhoneError,
} from '@qorgon/shared';

/**
 * Formatlanadigan kiritish maydonlari.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Qiymat KO'RINISHI va SAQLANISHI ajratilgan
 *
 *  Har ikkala maydon ham formada MATN saqlaydi, lekin turli shaklda:
 *
 *    `MoneyInput` — faqat raqamlar (`"1234567"`). Serverga aynan shu
 *      ketadi, ya'ni yuborishdan oldin tozalash kerak emas.
 *
 *    `PhoneInput` — formatlangan holat (`"+998 90 123 45 67"`). Serverga
 *      yuborishdan OLDIN `normalizePhone()` orqali `+998901234567` ga
 *      keltirilishi SHART — server sxemasi aynan shuni kutadi.
 * ══════════════════════════════════════════════════════════════════════
 */

interface MoneyInputProps {
  /** Faqat raqamlardan iborat satr. Bo'sh bo'lishi mumkin. */
  value: string;
  onChange: (rawDigits: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

/**
 * Pul summasi — terilayotgan paytda uch xonadan guruhlanadi.
 *
 * `type="number"` ATAYLAB ishlatilmaydi: u probel bilan guruhlashga
 * yo'l qo'ymaydi va brauzerning o'q tugmalari katta summalarda
 * foydasiz. `inputMode="numeric"` esa telefonda raqamli klaviatura
 * ochadi — kerakli xatti-harakat shu.
 */
export function MoneyInput({
  value,
  onChange,
  placeholder = '0',
  required,
  disabled,
}: MoneyInputProps) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="off"
      required={required}
      disabled={disabled}
      placeholder={placeholder}
      value={formatMoneyInput(value)}
      onChange={(e) => onChange(onlyDigits(e.target.value))}
      suffix={<span style={{ opacity: 0.45, fontSize: 12 }}>{CURRENCY_LABEL}</span>}
    />
  );
}

interface PhoneInputProps {
  /** Formatlangan satr (`"+998 90 123 45 67"`) yoki bo'sh. */
  value: string;
  onChange: (formatted: string) => void;
  required?: boolean;
  disabled?: boolean;
}

/**
 * Telefon raqami — `+998 XX XXX XX XX` shaklida.
 *
 * Mamlakat kodi o'zi qo'shiladi, foydalanuvchi faqat 9 xonani teradi.
 * Maydon to'liq tozalanganda `+998` QAYTA PAYDO BO'LMAYDI: aks holda
 * raqamni butunlay o'chirib bo'lmasdi (ixtiyoriy maydon uchun muhim).
 *
 * Xato TERISHNI TO'XTATMAYDI — noto'g'ri kod yoki chala raqam maydon
 * tagida matn bo'lib chiqadi, formani yuborishni esa chaqiruvchi
 * `optionalUzPhoneError` orqali o'zi to'sadi. Terilayotgan paytda
 * raqamni rad etish odamni chalg'itardi: u kodni oxirida ham
 * tuzatishi mumkin.
 */
export function PhoneInput({ value, onChange, required, disabled }: PhoneInputProps) {
  // Bo'sh maydon xato emas: telefon do'kon va kuryerda ixtiyoriy.
  // `required` berilgan joyda bo'shligini brauzerning o'zi ushlaydi.
  const error = optionalUzPhoneError(value);

  return (
    <>
      <Input
        inputMode="tel"
        autoComplete="tel"
        required={required}
        disabled={disabled}
        status={error ? 'error' : undefined}
        placeholder="+998 90 123 45 67"
        value={formatPhoneInput(value)}
        onChange={(e) => onChange(formatPhoneInput(e.target.value))}
      />
      {error && (
        <div style={{ fontSize: 12, color: 'var(--stop, #ff4d4f)', marginTop: 6 }}>{error}</div>
      )}
    </>
  );
}
