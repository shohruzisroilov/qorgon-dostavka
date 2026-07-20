import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { passwordLoginSchema, type PasswordLoginInput } from '@qorgon/shared';
import { useAuth } from './AuthContext';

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
 *  hujum yuzasi bo'lardi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function LoginScreen() {
  const { login } = useAuth();

  /** Serverdan kelgan xato — maydonga emas, butun urinishga tegishli. */
  const [serverError, setServerError] = useState<string | null>(null);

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
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Kirish amalga oshmadi');
      // Parol tozalanadi, login qoladi: xato ko'pincha paroldadir va
      // loginni qayta terish ortiqcha ish bo'lardi.
      setValue('password', '');
    }
  });

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit} noValidate>
        <h1 className="login-title">Qo'rg'on Dostavka</h1>
        <p className="login-subtitle">Boshqaruv paneli</p>

        <label className="login-label" htmlFor="username">
          Login
        </label>
        <input
          id="username"
          className="login-input"
          autoComplete="username"
          autoFocus
          aria-invalid={Boolean(errors.username)}
          {...register('username')}
        />
        {errors.username && (
          <p className="login-error" role="alert">
            {errors.username.message}
          </p>
        )}

        <label className="login-label" htmlFor="password">
          Parol
        </label>
        <input
          id="password"
          className="login-input"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(errors.password)}
          {...register('password')}
        />
        {errors.password && (
          <p className="login-error" role="alert">
            {errors.password.message}
          </p>
        )}

        {serverError && (
          <p className="login-error" role="alert">
            {serverError}
          </p>
        )}

        <button className="login-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Tekshirilmoqda...' : 'Kirish'}
        </button>
      </form>
    </div>
  );
}
