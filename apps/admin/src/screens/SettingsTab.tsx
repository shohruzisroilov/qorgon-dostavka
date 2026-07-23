import { Row, Col, Input, Button } from 'antd';
import { onlyDigits } from '@qorgon/shared';
import { MoneyInput } from './inputs';
import { IconSettings, IconStore, IconCourier, IconOrder } from './icons';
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
  const isNeighborhood = scope.kind === 'neighborhood';

  return (
    <form onSubmit={onSubmit} className="settings-page">
      {/* ── Sarlavha ─────────────────────────────────────────────── */}
        <div className="settings-head">
          <span className="settings-head__icon">
            <IconSettings />
          </span>
          <div>
            <h3 className="settings-head__title">
              {isNeighborhood ? 'Mahalla tariflari' : 'Standart tariflar'}
            </h3>
            <p className="settings-head__sub">
              {isNeighborhood ? (
                <>
                  Faqat <span className="settings-chip">{scope.name}</span> mahallasi
                  uchun. Bu yerdagi qiymatlar standart tarif ustiga yoziladi.
                </>
              ) : (
                <>
                  Bu qiymatlar o'z tarifini belgilamagan barcha mahallalarga
                  qo'llanadi. O'z tarifi bor mahallalar o'zgarmaydi.
                </>
              )}
            </p>
          </div>
        </div>

        {/* ── Komissiya ────────────────────────────────────────────── */}
        <div className="settings-section">
          <div className="settings-section__label">Komissiya · har buyurtma uchun</div>

          <Row gutter={[16, 18]}>
            <Col xs={24} sm={12}>
              <label className="settings-label">
                <IconStore /> Do'kon komissiya haqi
              </label>
              <MoneyInput
                value={settings.commissionStoreAmount}
                onChange={(commissionStoreAmount) =>
                  setSettings({ ...settings, commissionStoreAmount })
                }
              />
              <p className="settings-hint">
                Har yakunlangan buyurtmada do'kon balansidan yechiladi.
              </p>
            </Col>

            <Col xs={24} sm={12}>
              <label className="settings-label">
                <IconCourier /> Kuryer komissiya haqi
              </label>
              <MoneyInput
                value={settings.commissionCourierAmount}
                onChange={(commissionCourierAmount) =>
                  setSettings({ ...settings, commissionCourierAmount })
                }
              />
              <p className="settings-hint">
                Har yakunlangan buyurtmada kuryer balansidan yechiladi.
              </p>
            </Col>
          </Row>
        </div>

        {/* ── Buyurtma ─────────────────────────────────────────────── */}
        <div className="settings-section">
          <div className="settings-section__label">Buyurtma</div>

          <Row gutter={[16, 18]}>
            <Col xs={24} sm={12}>
              <label className="settings-label">
                <IconOrder /> Do'kon tasdiqlash vaqti
              </label>
              <Input
                inputMode="numeric"
                autoComplete="off"
                value={settings.orderConfirmTimeoutMinutes}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    orderConfirmTimeoutMinutes: onlyDigits(e.target.value),
                  })
                }
                suffix={<span style={{ opacity: 0.45, fontSize: 12 }}>daqiqa</span>}
              />
              <p className="settings-hint">
                Do'kon shu vaqt ichida tasdiqlamasa, buyurtma avtomatik bekor
                bo'ladi.
              </p>
            </Col>

            <Col xs={24} sm={12}>
              <label className="settings-label">
                <IconCourier /> Kuryer xizmat haqi
              </label>
              <MoneyInput
                value={settings.orderDeliveryFee}
                onChange={(orderDeliveryFee) =>
                  setSettings({ ...settings, orderDeliveryFee })
                }
              />
              <p className="settings-hint">
                Har buyurtmaga avtomatik qo'shiladi. Do'kon emas, siz
                belgilaysiz.
              </p>
            </Col>
          </Row>
        </div>

        {/* ── Saqlash ──────────────────────────────────────────────── */}
        <div className="settings-foot">
          <Button type="primary" htmlType="submit" size="large" loading={loading}>
            Sozlamalarni saqlash
          </Button>
        </div>
    </form>
  );
}
