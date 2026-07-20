import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createOrderSchema } from '@qorgon/shared';
import { Card, EmptyState, Field, Screen, Section } from '@qorgon/design';
import { Glyph, type StoreTileLike } from './shared';
import { useBackButton, useMainButton } from '../telegram/useTelegramButtons';
import { haptic } from '../telegram/telegram';

/**
 * Zayavka yuborish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bu katalog EMAS — ilova faqat aloqani boshlaydi.
 *
 *  Mijoz nima olishini va summani do'kon bilan TELEFONDA kelishadi.
 *  Ilovaning vazifasi — do'konga "shu mijozdan zayavka keldi" degan
 *  signalni yetkazish va aloqa ma'lumotini berish. Shuning uchun bu
 *  ekranda savat, miqdor tanlagichi yoki narx yo'q.
 *
 *  Mijozdan faqat BITTA narsa majburiy so'raladi — manzil, chunki uni
 *  kuryer ilovada ko'rishi kerak. Izoh ixtiyoriy: ilgari u majburiy
 *  edi va mijozni amalda ishlatilmaydigan matn yozishga majburlardi.
 * ══════════════════════════════════════════════════════════════════════
 */

/**
 * `maxLength` — brauzerning o'zi kiritishni to'xtatadi.
 *
 * Minimal uzunlik BU YERDA YO'Q: uni `createOrderSchema` tekshiradi.
 * Ilgari chegaralar ikki joyda turardi va bir-biridan ajralib ketishi
 * mumkin edi.
 */
const ADDRESS_MAX = 500;
const NOTE_MAX = 1000;

/**
 * Oxirgi manzil brauzerda saqlanadi.
 *
 * Mijoz deyarli har doim bitta manzilga — uyiga buyurtma beradi.
 * Uni har safar qayta yozdirish ma'nosiz ish.
 */
const ADDRESS_KEY = 'qorgon:last-address';

function readLastAddress(): string {
  try {
    return localStorage.getItem(ADDRESS_KEY) ?? '';
  } catch {
    // Telegram ba'zi qurilmalarda localStorage'ni bloklaydi — bu
    // buyurtma berishga to'sqinlik qilmasligi kerak.
    return '';
  }
}

function rememberAddress(value: string): void {
  try {
    localStorage.setItem(ADDRESS_KEY, value);
  } catch {
    /* ixtiyoriy qulaylik — xato bo'lsa e'tiborsiz */
  }
}

export interface CreateOrderScreenProps {
  stores: StoreTileLike[];
  /** Mijoz do'konni bosh ekranda tanlagan bo'lishi mumkin. */
  initialStoreId?: string | null;
  loading: boolean;
  /** Serverdan kelgan xato (balans yetarli emas, do'kon yopiq va h.k.). */
  error: string | null;
  onBack: () => void;
  onSubmit: (input: {
    storeId: string;
    deliveryAddress: string;
    /** Ixtiyoriy — asosiy kelishuv telefon orqali bo'ladi. */
    customerNote?: string;
  }) => void;
}

export function CreateOrderScreen({
  stores,
  initialStoreId,
  loading,
  error,
  onBack,
  onSubmit,
}: CreateOrderScreenProps) {
  const [storeId, setStoreId] = useState<string | null>(initialStoreId ?? null);

  useBackButton(onBack);

  /**
   * Forma SERVER sxemasi bilan tekshiriladi.
   *
   * `createOrderSchema` — aynan backend `POST /orders` da ishlatiladigan
   * sxema. Chegaralar (`ADDRESS_MIN` va h.k.) client'da qayta
   * yozilmaydi: ilgari ular ikki joyda turgan va bir-biridan ajralib
   * ketishi mumkin edi.
   *
   * `storeId` formada emas, alohida `useState` da — u matn maydoni
   * emas, ro'yxatdan tanlanadi va tanlangani vizual ko'rinadi.
   * Sxemaga uzatilishi uchun submit paytida qo'shiladi.
   */
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(createOrderSchema.omit({ storeId: true })),
    mode: 'onBlur',
    defaultValues: { deliveryAddress: readLastAddress(), customerNote: '' },
  });

  const submit = handleSubmit((values) => {
    if (!storeId) return;

    rememberAddress(values.deliveryAddress);
    haptic.tap();
    onSubmit({
      storeId,
      deliveryAddress: values.deliveryAddress,
      customerNote: values.customerNote,
    });
  });

  useMainButton({
    text: 'Zayavka yuborish',
    onClick: submit,
    // Do'kon tanlanmagan bo'lsa tugma o'chiq — bu sxema tekshiruvidan
    // tashqarida, chunki `storeId` formada emas.
    disabled: !storeId,
    loading,
  });

  if (stores.length === 0) {
    return (
      <Screen>
        <h1 className="app-top__greeting">Buyurtma berish</h1>
        <EmptyState
          icon={<Glyph.Store />}
          title="Hozircha ochiq do'kon yo'q"
          description="Do'konlar ish boshlaganda buyurtma berish mumkin bo'ladi."
          action={{ label: 'Orqaga', onClick: onBack }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <h1 className="app-top__greeting">Buyurtma berish</h1>

      {/* Server xatosi tepada: u maydonga emas, butun amalga tegishli
          (do'kon balansi, faol buyurtma cheklovi, do'kon yopilgani). */}
      {error && (
        <Card>
          <p style={{ color: 'var(--stop)', fontSize: 'var(--text-label)' }} role="alert">
            {error}
          </p>
        </Card>
      )}

      <Section title="Do'kon">
        <div className="qd-stack">
          {stores.map((store) => (
            <button
              key={store.id}
              type="button"
              className="qd-card qd-card--interactive"
              onClick={() => setStoreId(store.id)}
              style={
                store.id === storeId
                  ? { borderColor: 'var(--brand)', background: 'var(--brand-weak)' }
                  : undefined
              }
              aria-pressed={store.id === storeId}
            >
              <div className="qd-spread">
                <span className="qd-stack" style={{ gap: 3, alignItems: 'flex-start' }}>
                  <span style={{ fontWeight: 600 }}>{store.name}</span>
                  {(store.category || store.address) && (
                    <span className="qd-muted" style={{ fontSize: 'var(--text-caption)' }}>
                      {store.category ?? store.address}
                    </span>
                  )}
                </span>
                {store.id === storeId && (
                  <span style={{ color: 'var(--brand)' }} aria-hidden>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 12l5 5L20 6" />
                    </svg>
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Yetkazish">
        <Field
          label="Yetkazish manzili"
          placeholder="Ko'cha, uy va xonadon raqami"
          hint="Kuryer topa olishi uchun mo'ljal ham qo'shing."
          error={errors.deliveryAddress?.message ?? null}
          maxLength={ADDRESS_MAX}
          {...register('deliveryAddress')}
        />

        <Field
          label="Izoh (ixtiyoriy)"
          multiline
          placeholder="Masalan: kechqurun 18:00 dan keyin"
          hint="Kerak bo'lsa yozing. Nima olishni do'konchi bilan telefonda kelishasiz."
          error={errors.customerNote?.message ?? null}
          maxLength={NOTE_MAX}
          {...register('customerNote')}
        />
      </Section>

      <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
        Zayavka yuborilgach do'konchi siz bilan bog'lanadi: nima kerakligini va summani
        telefonda kelishasiz. Kelishilgan summani do'konchi ilovaga kiritadi va siz uni
        ko'rasiz.
      </p>
    </Screen>
  );
}
