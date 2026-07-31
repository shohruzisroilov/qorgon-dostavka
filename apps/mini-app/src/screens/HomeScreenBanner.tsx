import { Smartphone, X } from 'lucide-react';
import { Button } from '@qorgon/design';
import { useHomeScreenPrompt } from '../hooks/useHomeScreenPrompt';

/**
 * "Ilovani telefon ekraniga qo'shing" banneri.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Nega bu banner bor
 *
 *  Mijozlar botga a'zo, lekin uni TOPOLMAYAPTI: chat ro'yxatida
 *  o'nlab guruh va kanal orasida bot ko'rinmay ketadi. Har safar
 *  qidirishga majbur bo'lgan odam esa buyurtma bermay qo'yadi.
 *
 *  Bosh ekrandagi ikonka bu zanjirni butunlay uzadi — ilova Telegram
 *  ichidan emas, telefonning o'zidan ochiladi.
 *
 *  Matn "nima qilinadi" emas, "nima uchun kerak" ni aytadi: foyda
 *  ko'rinmasa, odam tizim dialogini o'qimasdan rad etadi.
 * ══════════════════════════════════════════════════════════════════════
 *
 *  Ko'rinish shartlari va takrorlash siyosati `useHomeScreenPrompt` da.
 *  Bu komponent faqat ko'rinishni chizadi.
 */
export function HomeScreenBanner() {
  const { visible, add, dismiss } = useHomeScreenPrompt();

  if (!visible) return null;

  return (
    <div className="qd-notice" role="region" aria-label="Ilovani telefon ekraniga qo'shish">
      <Smartphone size={22} strokeWidth={2} aria-hidden className="qd-notice__icon" />

      <div className="qd-notice__body">
        <p className="qd-notice__title">Ilovani telefon ekraniga qo‘shing</p>
        <p className="qd-notice__text">
          Keyingi safar botni chatlar orasidan qidirmaysiz — ilova bir bosishda ochiladi.
        </p>

        <div className="qd-notice__actions">
          <Button variant="primary" size="sm" onClick={add}>
            Qo‘shish
          </Button>
          <Button variant="ghost" size="sm" onClick={dismiss}>
            Keyinroq
          </Button>
        </div>
      </div>

      <button type="button" onClick={dismiss} aria-label="Yopish" className="qd-notice__close">
        <X size={18} strokeWidth={2.5} aria-hidden />
      </button>
    </div>
  );
}
