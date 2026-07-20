import { Field } from './ui';
import type { AdminSettings } from './admin-types';

interface Props {
  settings: AdminSettings;
  setSettings: (settings: AdminSettings) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  /** Qaysi qatlam tahrirlanayotgani — faqat tushuntirish matni uchun. */
  scope: { kind: 'neighborhood'; name: string } | { kind: 'global' };
}

/**
 * Tariflar.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Bir komponent, ikki qamrov
 *
 *  Kim ochganiga qarab boshqa qatlamni tahrirlaydi — buni backend
 *  `auth.activeRole` bo'yicha hal qiladi, client hech qanday
 *  `neighborhoodId` yubormaydi:
 *
 *    SUPER_ADMIN → o'z mahallasi
 *    ADMIN       → global standart (mahallalar o'z qiymatini
 *                  bermagan bo'lsa shunga tushadi)
 *
 *  `scope` faqat MATN uchun: foydalanuvchi qaysi qatlamni
 *  o'zgartirayotganini bilishi kerak.
 * ══════════════════════════════════════════════════════════════════════
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Summalar `type="text"`, `type="number"` emas
 *
 *  Bu qiymatlar backend'da `Decimal` va string sifatida yuboriladi.
 *  `type="number"` bo'lsa brauzer ularni float'ga aylantiradi va
 *  "10000.50" kabi qiymat yaxlitlanib ketishi mumkin — komissiya
 *  hisobida esa har tiyin buxgalteriyaga tushadi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function SettingsTab({ settings, setSettings, loading, onSubmit, scope }: Props) {
  return (
    <form onSubmit={onSubmit} className="card-glass">
      <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>
        {scope.kind === 'global' ? 'Standart tariflar' : 'Mahalla tariflari'}
      </h3>
      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
        {scope.kind === 'global'
          ? "Bu qiymatlar o'z tarifini belgilamagan barcha mahallalarga qo'llanadi. O'z tarifi bor mahallalar o'zgarmaydi."
          : `Faqat "${scope.name}" uchun. Bu yerda o'zgartirilgan qiymat standart tarif ustiga yoziladi.`}
      </p>

      <Field label="Do'kon komissiya haqi (UZS)">
        <input
          type="text"
          className="input-glass"
          value={settings.commissionStoreAmount}
          onChange={(e) => setSettings({ ...settings, commissionStoreAmount: e.target.value })}
        />
      </Field>

      <Field label="Kuryer komissiya haqi (UZS)">
        <input
          type="text"
          className="input-glass"
          value={settings.commissionCourierAmount}
          onChange={(e) => setSettings({ ...settings, commissionCourierAmount: e.target.value })}
        />
      </Field>

      <Field label="Do'kon tasdiqlash vaqti (daqiqa)" last>
        <input
          type="text"
          className="input-glass"
          value={settings.orderConfirmTimeoutMinutes}
          onChange={(e) => setSettings({ ...settings, orderConfirmTimeoutMinutes: e.target.value })}
        />
      </Field>

      <button type="submit" className="btn-primary" disabled={loading}>
        {loading ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}
      </button>
    </form>
  );
}
