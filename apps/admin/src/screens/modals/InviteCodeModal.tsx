import { useState } from 'react';
import { Check } from 'lucide-react';
import { Modal } from '../ui';
import type { CreatedInvite } from '../admin-types';

interface Props {
  invite: CreatedInvite;
  onClose: () => void;
}

/**
 * Yaratilgan taklif kodini ko'rsatish.
 *
 * ══════════════════════════════════════════════════════════════════════
 *  Kod BIR MARTA ko'rsatiladi
 *
 *  Backend uni faqat yaratilganda qaytaradi — keyin ro'yxatdan qayta
 *  o'qib bo'lmaydi. Shuning uchun oyna yopilishidan oldin admin uni
 *  nusxalab olishi kerak, va nusxalash tugmasi natijani ko'rsatadi:
 *  `alert` ishlatilmaydi, chunki Telegram mini-app ichida u ba'zi
 *  klientlarda umuman chiqmaydi va admin nusxalanganiga ishonchi
 *  komil bo'lmay qoladi.
 * ══════════════════════════════════════════════════════════════════════
 */
export function InviteCodeModal({ invite, onClose }: Props) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.code);
      setCopied(true);
    } catch {
      // Clipboard API HTTPS'siz kontekstda yoki ruxsatsiz ishlamaydi.
      // Kod baribir ekranda turibdi — qo'lda ko'chirish mumkin.
      setCopied(false);
    }
  };

  return (
    <Modal title="Taklif kodi yaratildi" onClose={onClose}>
      <p style={{ fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
        Ushbu bir martalik kodni foydalanuvchiga yuboring. Oyna yopilgach kod qayta
        ko'rsatilmaydi.
      </p>

      <div
        style={{
          background: 'rgba(255,255,255,0.08)',
          padding: '16px',
          borderRadius: 'var(--radius-md)',
          fontSize: '24px',
          fontWeight: 'bold',
          letterSpacing: '4px',
          textAlign: 'center',
          color: 'var(--color-accent)',
          marginBottom: '20px',
        }}
      >
        {invite.code}
      </div>

      <button className="btn-primary" onClick={copy}>
        {copied ? (
          <><Check size={16} strokeWidth={2.5} aria-hidden style={{ marginRight: 6 }} />Nusxalandi</>
        ) : (
          'Nusxalash'
        )}
      </button>
      <button className="btn-secondary" onClick={onClose} style={{ marginTop: '8px' }}>
        Yopish
      </button>
    </Modal>
  );
}
