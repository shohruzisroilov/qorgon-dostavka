import { useEffect, useMemo, useState } from 'react';
import { Field, Screen } from '@qorgon/design';
import { isValidUzPhone, normalizePhone, optionalUzPhoneError } from '@qorgon/shared';
import { useAuth } from '../context/AuthContext';
import { useMainButton } from '../telegram/useTelegramButtons';
import { haptic } from '../telegram/telegram';

interface NeighborhoodOption {
  id: string;
  name: string;
  region?: string | null;
}

function formatUzPhone(value: string): string {
  let input = value.replace(/[^\d+]/g, '');

  if (!input.startsWith('+')) {
    if (input.startsWith('998')) {
      input = '+' + input;
    } else if (input.length > 0) {
      input = '+998' + input;
    } else {
      input = '+998';
    }
  }

  const prefix = '+998';
  let rest = input.substring(4).replace(/\D/g, '');
  rest = rest.substring(0, 9);

  let formatted = prefix;
  if (rest.length > 0) {
    const code = rest.substring(0, 2);
    formatted += ` (${code}`;
    if (rest.length > 2) {
      formatted += `) ${rest.substring(2, 5)}`;
      if (rest.length > 5) {
        formatted += `-${rest.substring(5, 7)}`;
        if (rest.length > 7) {
          formatted += `-${rest.substring(7, 9)}`;
        }
      }
    }
  }
  return formatted;
}

/**
 * Mijoz onboarding'i.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Yangi mijoz mahallasiz yaratiladi. Do'konlar mahalla bo'yicha
 *  ko'rsatiladi, shuning uchun mahalla tanlanmaguncha bosh ekran
 *  `/stores` dan 403 oladi. Bu ekran shu bo'shliqni to'ldiradi:
 *  ism + telefon + mahalla → `PATCH /users/me`.
 *
 *  Mahallalarni administrator kiritadi; bu yerda faqat FAOL bo'lganlar
 *  ro'yxatlanadi (`isActive=true`).
 * ══════════════════════════════════════════════════════════════════════
 */
export function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const { session, fetchApi, updateProfile } = useAuth();

  const [firstName, setFirstName] = useState(session?.user.firstName ?? '');
  const [phone, setPhone] = useState(
    session?.user.phoneNumber ? formatUzPhone(session.user.phoneNumber) : '+998'
  );
  const [neighborhoodId, setNeighborhoodId] = useState<string | null>(
    session?.role?.neighborhoodId ?? null,
  );

  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodOption[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Faol mahallalar ro'yxati.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setListError(null);
        const res = await fetchApi('/neighborhoods?isActive=true&limit=100');
        if (!cancelled) setNeighborhoods((res?.data ?? []) as NeighborhoodOption[]);
      } catch (err: any) {
        if (!cancelled) setListError(err.message ?? 'Mahallalarni yuklab bo\'lmadi');
      } finally {
        if (!cancelled) setListLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchApi]);

  const normalizedPhone = useMemo(() => normalizePhone(phone), [phone]);

  /*
    Xato faqat ODAM biror narsa yozgandan keyin ko'rinadi.

    Maydon `+998` bilan ochiladi, ya'ni "bo'sh" holat. O'shanda ham
    qizil yozuv chiqarish ekranga hali tegmagan foydalanuvchini
    ayblagandek bo'lardi — shuning uchun `optionalUzPhoneError`.
    Yuborishni esa to'liq tekshiruv to'sadi.
  */
  const phoneError = optionalUzPhoneError(phone);

  const valid =
    firstName.trim().length > 0 && isValidUzPhone(phone) && neighborhoodId !== null;

  const submit = async () => {
    if (!valid || submitting) return;
    setFormError(null);
    setSubmitting(true);
    haptic.tap();
    try {
      await updateProfile({
        firstName: firstName.trim(),
        phoneNumber: normalizedPhone,
        neighborhoodId: neighborhoodId!,
      });
      haptic.success();
      onDone();
    } catch (err: any) {
      setFormError(err.message ?? 'Saqlab bo\'lmadi');
    } finally {
      setSubmitting(false);
    }
  };

  useMainButton({
    text: 'Davom etish',
    onClick: submit,
    disabled: !valid,
    loading: submitting,
  });

  return (
    <Screen>
      <h1 className="app-top__greeting">Xush kelibsiz{firstName ? `, ${firstName}` : ''}!</h1>

      <Field
        label="Ismingiz"
        placeholder="Ism"
        value={firstName}
        maxLength={128}
        disabled={submitting}
        onChange={(e) => {
          setFirstName(e.currentTarget.value);
          setFormError(null);
        }}
      />

      <Field
        label="Telefon raqamingiz"
        placeholder="+998 (90) 123-45-67"
        value={phone}
        type="tel"
        inputMode="tel"
        disabled={submitting}
        hint="+998 bilan boshlanadi"
        error={phoneError ?? undefined}
        onChange={(e) => {
          const formatted = formatUzPhone(e.currentTarget.value);
          setPhone(formatted);
          setFormError(null);
        }}
      />

      <div className="qd-field">
        <label className="qd-field__label">Mahallangiz</label>
        {listLoading ? (
          <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
            Mahallalar yuklanmoqda…
          </p>
        ) : listError ? (
          <p className="qd-field__error">{listError}</p>
        ) : neighborhoods.length === 0 ? (
          <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
            Hozircha mahalla qo'shilmagan. Administrator mahalla qo'shgach, qayta urinib
            ko'ring.
          </p>
        ) : (
          <select
            className="qd-field__input"
            value={neighborhoodId ?? ''}
            disabled={submitting}
            style={{
              appearance: 'none',
              backgroundImage: `url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpath d='m6 9 6 6 6-6'/%3e%3c/svg%3e")`,
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 12px center',
              backgroundSize: '16px',
              paddingRight: '32px',
              color: neighborhoodId ? 'var(--ink)' : 'var(--ink-muted)',
            }}
            onChange={(e) => {
              const val = e.target.value;
              setNeighborhoodId(val ? val : null);
              setFormError(null);
              haptic.tap();
            }}
          >
            <option value="" disabled style={{ color: 'var(--ink-muted)' }}>
              Mahallangizni tanlang
            </option>
            {neighborhoods.map((n) => (
              <option key={n.id} value={n.id} style={{ background: 'var(--surface)', color: 'var(--ink)' }}>
                {n.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {formError && (
        <p className="qd-field__error" role="alert" style={{ marginTop: 'var(--sp-2)' }}>
          {formError}
        </p>
      )}
    </Screen>
  );
}
