import { useEffect, useMemo, useState } from 'react';
import { Card, Field, Screen, Section } from '@qorgon/design';
import { isValidUzPhone, normalizePhone, optionalUzPhoneError } from '@qorgon/shared';
import { useAuth } from '../context/AuthContext';
import { useMainButton, useBackButton } from '../telegram/useTelegramButtons';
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
 * Profilni tahrirlash — onboarding'dan keyingi o'zgartirishlar uchun.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Kim nimani o'zgartira oladi
 *
 *  Ism va telefon — HAMMA rol uchun tahrirlanadi. Ular `User` yozuviga
 *  yoziladi va faqat foydalanuvchining O'Z hisobiga tegishli. Diqqat:
 *  kuryer/do'konchida mijozга ko'rinadigan nom `Courier.fullName` /
 *  `Store.name` (admin kiritgan) — bu ekran uni O'ZGARTIRMAYDI.
 *
 *  Mahalla — FAQAT mijoz o'zgartira oladi. Kuryer va do'konchining
 *  mahallasi admin tomonidan qulflangan (scope izolyatsiyasi): agar ular
 *  uni o'zgartira olsa, boshqa mahalladagi buyurtmalarga kirish ochilib
 *  ketardi. Shu sababli ular uchun mahalla faqat ko'rsatiladi, backend
 *  ham (`updateMyProfile`) buni ikkinchi qavat sifatida rad etadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function EditProfileScreen({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  const { session, fetchApi, updateProfile } = useAuth();

  useBackButton(onBack);

  const isCustomer = session?.role?.role === 'CUSTOMER';

  const [firstName, setFirstName] = useState(session?.user.firstName ?? '');
  const [lastName, setLastName] = useState(session?.user.lastName ?? '');
  const [phone, setPhone] = useState(
    session?.user.phoneNumber ? formatUzPhone(session.user.phoneNumber) : '+998'
  );
  const [neighborhoodId, setNeighborhoodId] = useState<string | null>(
    session?.role?.neighborhoodId ?? null,
  );

  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodOption[]>([]);
  const [listLoading, setListLoading] = useState(isCustomer);
  const [listError, setListError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Mahallalar ro'yxati faqat mijozга kerak — u yagona rol bu maydonni
  // o'zgartira oladi. Boshqa rollarda bu so'rovni yubormaymiz.
  useEffect(() => {
    if (!isCustomer) return;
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
  }, [fetchApi, isCustomer]);

  const normalizedPhone = useMemo(() => normalizePhone(phone), [phone]);

  // Bo'sh maydon uchun xato ko'rsatilmaydi — izohi `OnboardingScreen` da.
  const phoneError = optionalUzPhoneError(phone);

  const valid =
    firstName.trim().length > 0 &&
    isValidUzPhone(phone) &&
    (!isCustomer || neighborhoodId !== null);

  const submit = async () => {
    if (!valid || submitting) return;
    setFormError(null);
    setSubmitting(true);
    haptic.tap();
    try {
      await updateProfile({
        firstName: firstName.trim(),
        // Bo'sh familiya — ataylab `null`, "familiyani o'chirdim" degani.
        lastName: lastName.trim() || null,
        phoneNumber: normalizedPhone,
        // Mahallani FAQAT mijoz yuboradi. Boshqa rolda maydonni umuman
        // qo'shmaymiz — aks holda backend uni rad etardi (403).
        ...(isCustomer && neighborhoodId ? { neighborhoodId } : {}),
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
    text: 'Saqlash',
    onClick: submit,
    disabled: !valid,
    loading: submitting,
  });

  return (
    <Screen>
      <h1 className="app-top__greeting">Profilni tahrirlash</h1>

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
        label="Familiyangiz"
        placeholder="Familiya (ixtiyoriy)"
        value={lastName}
        maxLength={128}
        disabled={submitting}
        onChange={(e) => {
          setLastName(e.currentTarget.value);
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

      {isCustomer ? (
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
              Hozircha mahalla qo'shilmagan.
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
      ) : (
        // Kuryer/do'konchi: mahalla qulflangan, faqat ko'rsatiladi.
        <Section title="Mahallangiz">
          <Card>
            <div className="qd-spread">
              <span style={{ fontWeight: 600 }}>
                {session?.role?.neighborhoodName ?? '—'}
              </span>
              <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                Administrator belgilaydi
              </span>
            </div>
          </Card>
        </Section>
      )}

      {formError && (
        <p className="qd-field__error" role="alert" style={{ marginTop: 'var(--sp-2)' }}>
          {formError}
        </p>
      )}
    </Screen>
  );
}
