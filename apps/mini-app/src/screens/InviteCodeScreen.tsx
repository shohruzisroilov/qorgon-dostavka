import { useState } from 'react';
import { Card, Field, Screen } from '@qorgon/design';
import { useBackButton, useMainButton } from '../telegram/useTelegramButtons';
import { haptic } from '../telegram/telegram';

const CODE_LENGTH = 8;

export interface InviteCodeScreenProps {
  loading: boolean;
  /** Server qaytargan xato — maydon ostida ko'rsatiladi. */
  error: string | null;
  onBack: () => void;
  onSubmit: (code: string) => void;
}

/**
 * Taklif kodini faollashtirish.
 *
 * ══════════════════════════════════════════════════════════════════
 *  Xato matnlari ataylab ANIQ.
 *
 *  "Xato yuz berdi" foydalanuvchini boshi berk ko'chaga olib boradi:
 *  u kodni qayta yozadi, yana xato oladi va administratorga qo'ng'iroq
 *  qiladi. Har bir holat o'z xabariga ega bo'lsa, u nima qilishni
 *  o'zi biladi.
 * ══════════════════════════════════════════════════════════════════
 */
export function InviteCodeScreen({ loading, error, onBack, onSubmit }: InviteCodeScreenProps) {
  const [code, setCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useBackButton(onBack);

  const submit = () => {
    if (code.length !== CODE_LENGTH) {
      setLocalError(`Kod ${CODE_LENGTH} ta belgidan iborat`);
      return;
    }
    setLocalError(null);
    haptic.tap();
    onSubmit(code);
  };

  useMainButton({
    text: 'Faollashtirish',
    onClick: submit,
    disabled: code.length !== CODE_LENGTH,
    loading,
  });

  return (
    <Screen>
      <h1 className="app-top__greeting">Taklif kodi</h1>

      <Card>
        <p className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
          Administrator sizga 8 belgili kod bergan bo'lishi kerak. Kodni kiritsangiz,
          do'kon egasi yoki kuryer roli hisobingizga biriktiriladi.
        </p>
      </Card>

      <Field
        label="Kod"
        placeholder="ABC23456"
        value={code}
        error={localError ?? error}
        maxLength={CODE_LENGTH}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        disabled={loading}
        // Kod har doim katta harfda saqlanadi — foydalanuvchi kichik
        // harfda yozsa ham ishlashi kerak, bu uning xatosi emas.
        onChange={(e) => {
          setCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
          setLocalError(null);
        }}
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: '0.12em',
          textAlign: 'center',
        }}
      />
    </Screen>
  );
}
