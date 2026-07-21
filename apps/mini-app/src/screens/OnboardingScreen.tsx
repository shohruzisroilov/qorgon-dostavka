import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Field, Screen, Section } from '@qorgon/design';
import { useAuth } from '../context/AuthContext';
import { useMainButton } from '../telegram/useTelegramButtons';
import { haptic } from '../telegram/telegram';

interface NeighborhoodOption {
  id: string;
  name: string;
  region?: string | null;
}

const PHONE_RE = /^\+998\d{9}$/;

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
  const [phone, setPhone] = useState(session?.user.phoneNumber ?? '+998');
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

  const normalizedPhone = useMemo(() => {
    const digits = phone.replace(/[\s()\-]/g, '');
    return digits.startsWith('+') ? digits : `+${digits}`;
  }, [phone]);

  const valid =
    firstName.trim().length > 0 && PHONE_RE.test(normalizedPhone) && neighborhoodId !== null;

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

      <Card>
        <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
          Buyurtma berishni boshlash uchun ma'lumotlaringizni to'ldiring va
          mahallangizni tanlang. Do'konlar mahallangizga qarab ko'rsatiladi.
        </p>
      </Card>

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
        placeholder="+998 90 123 45 67"
        value={phone}
        type="tel"
        inputMode="tel"
        disabled={submitting}
        hint="+998 bilan boshlanadi"
        onChange={(e) => {
          setPhone(e.currentTarget.value);
          setFormError(null);
        }}
      />

      <Section title="Mahallangiz">
        {listLoading ? (
          <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
            Mahallalar yuklanmoqda…
          </p>
        ) : listError ? (
          <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
            {listError}
          </p>
        ) : neighborhoods.length === 0 ? (
          <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
            Hozircha mahalla qo'shilmagan. Administrator mahalla qo'shgach, qayta urinib
            ko'ring.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            {neighborhoods.map((n) => (
              <Button
                key={n.id}
                block
                variant={neighborhoodId === n.id ? 'primary' : 'secondary'}
                disabled={submitting}
                onClick={() => {
                  setNeighborhoodId(n.id);
                  setFormError(null);
                  haptic.tap();
                }}
              >
                {n.name}
              </Button>
            ))}
          </div>
        )}
      </Section>

      {formError && (
        <p className="qd-field__error" role="alert" style={{ marginTop: 'var(--space-2)' }}>
          {formError}
        </p>
      )}
    </Screen>
  );
}
