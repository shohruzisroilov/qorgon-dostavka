import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { passwordLoginSchema, type PasswordLoginInput } from '@qorgon/shared';
import { useAuth } from './AuthContext';

/**
 * Girih katagi — 80×80.
 *
 * Sakkiz burchakli yulduz (ikkita ustma-ust kvadrat) va uni qo'shni
 * kataklarga ulaydigan tasmalar. Markaziy Osiyo me'morchiligidagi
 * o'yma panjara naqshi — mahsulot nomi ("Qo'rg'on" — qal'a) va joyi
 * shu yerdan keladi.
 *
 * `stroke="currentColor"` — rang CSS'dan boshqariladi.
 */
function GirihPattern() {
  return (
    <svg className="login-lattice" aria-hidden="true">
      <defs>
        <pattern id="girih" width="80" height="80" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            {/* Yulduz: romb + kvadrat ustma-ust */}
            <path d="M40 13 L67 40 L40 67 L13 40 Z" />
            <path d="M21 21 H59 V59 H21 Z" />
            {/* Yulduz uchlaridan katak qirralarigacha tasmalar */}
            <path d="M40 13 V0 M67 40 H80 M40 67 V80 M13 40 H0" />
            {/* Kvadrat burchaklaridan katak burchaklarigacha */}
            <path d="M59 21 L80 0 M59 59 L80 80 M21 59 L0 80 M21 21 L0 0" />
            {/* Burchak yulduzchalari — qo'shni kataklar bilan qo'shilib
                to'liq shakl hosil qiladi */}
            <path d="M0 -11 L11 0 L0 11 L-11 0 Z" />
            <path d="M80 -11 L91 0 L80 11 L69 0 Z" />
            <path d="M0 69 L11 80 L0 91 L-11 80 Z" />
            <path d="M80 69 L91 80 L80 91 L69 80 Z" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#girih)" />
    </svg>
  );
}

/** Brend belgisi — panjaradagi yulduzning o'zi. */
function StarMark() {
  return (
    <svg
      className="login-mark"
      width="46"
      height="46"
      viewBox="0 0 80 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M40 10 L70 40 L40 70 L10 40 Z" />
      <path d="M19 19 H61 V61 H19 Z" />
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
      {open && <path d="M3 3l18 18" />}
    </svg>
  );
}

/**
 * Kirish ekrani.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Validatsiya SERVER sxemasidan
 *
 *  `passwordLoginSchema` — aynan backend `/auth/login` da ishlatiladigan
 *  sxema. Client uni qayta yozmaydi, IMPORT qiladi.
 *
 *  Nega muhim: qoidalar ikki joyda yozilsa (masalan login uzunligi),
 *  ular vaqt o'tib ajralib ketadi. Client o'tkazib yuboradi, server
 *  rad etadi — foydalanuvchi esa nima noto'g'ri ekanini tushunmaydi.
 *
 *  Ro'yxatdan o'tish YO'Q: hisoblarni faqat ADMIN yaratadi, ADMIN'ni
 *  esa seed. Ochiq ro'yxatdan o'tish boshqaruv paneli uchun keraksiz
 *  hujum yuzasi bo'lardi. Buni ekran pastida OCHIQ aytamiz — aks holda
 *  yangi super admin "qayerdan ro'yxatdan o'taman?" deb qidiradi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function LoginScreen() {
  const { login } = useAuth();
  const navigate = useNavigate();

  /** Serverdan kelgan xato — maydonga emas, butun urinishga tegishli. */
  const [serverError, setServerError] = useState<string | null>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PasswordLoginInput>({
    resolver: zodResolver(passwordLoginSchema),
    // Foydalanuvchi maydondan chiqqanda tekshiriladi. `onChange`
    // bo'lsa, birinchi harfdayoq "juda qisqa" deb qizarardi.
    mode: 'onBlur',
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login(values.username, values.password);

      // Kirishdan keyin HAR DOIM bosh sahifa.
      //
      // Sessiya tugaganda URL o'zgarmaydi — foydalanuvchi masalan
      // `/settings` da turgan bo'lsa, kirish formasi ham o'sha
      // manzilda ochiladi va kirgach o'sha yerga tushib qolardi.
      // Boshqa hisob bilan kirilganda bu yanada chalkash: yangi
      // foydalanuvchi o'ziga umuman tegishli bo'lmagan bo'limda
      // paydo bo'lardi (SUPER_ADMIN'da `/settings` bor, lekin
      // `/neighborhoods` yo'q).
      //
      // `replace` — eski manzil tarixda qolmaydi, "orqaga" tugmasi
      // kirishdan oldingi sahifaga qaytarmaydi.
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Kirish amalga oshmadi');
      // Parol tozalanadi, login qoladi: xato ko'pincha paroldadir va
      // loginni qayta terish ortiqcha ish bo'lardi.
      setValue('password', '');
      setPasswordVisible(false);
    }
  });

  return (
    <div className="login-page">
      <div className="login-glow" aria-hidden="true" />
      <GirihPattern />

      <div className="login-brand">
        <StarMark />
        <h1 className="login-title">Qo'rg'on Dostavka</h1>
        <p className="login-subtitle">Boshqaruv paneli</p>
      </div>

      <form className="login-card" onSubmit={onSubmit} noValidate>
        <label className="login-label" htmlFor="username">
          Login
        </label>
        <div className="login-field">
          <input
            id="username"
            className="login-input"
            autoComplete="username"
            autoFocus
            aria-invalid={Boolean(errors.username)}
            {...register('username')}
          />
        </div>
        {errors.username && (
          <p className="login-error" role="alert">
            {errors.username.message}
          </p>
        )}

        <label className="login-label" htmlFor="password">
          Parol
        </label>
        <div className="login-field">
          <input
            id="password"
            className="login-input login-input--password"
            type={passwordVisible ? 'text' : 'password'}
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            {...register('password')}
          />
          <button
            type="button"
            className="login-reveal"
            onClick={() => setPasswordVisible((v) => !v)}
            aria-label={passwordVisible ? 'Parolni yashirish' : 'Parolni ko\'rsatish'}
          >
            <EyeIcon open={passwordVisible} />
          </button>
        </div>
        {errors.password && (
          <p className="login-error" role="alert">
            {errors.password.message}
          </p>
        )}

        {serverError && (
          <p className="login-error login-error--server" role="alert">
            {serverError}
          </p>
        )}

        <button className="login-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Tekshirilmoqda…' : 'Kirish'}
        </button>
      </form>

      <p className="login-note">
        Hisoblarni administrator ochadi — ro'yxatdan o'tish yo'q.
      </p>
    </div>
  );
}
