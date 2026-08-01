import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ListSkeleton,
  LoadingAnnouncer,
  Screen,
  Section,
} from '@qorgon/design';
import { formatPhone } from '@qorgon/shared';
import { Glyph } from './shared';

const ROLE_LABELS: Record<string, string> = {
  CUSTOMER: 'Mijoz',
  STORE_OWNER: 'Do\'kon egasi',
  COURIER: 'Kuryer',
  SUPER_ADMIN: 'Mahalla administratori',
  ADMIN: 'Administrator',
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

// ═══════════════════════════════════════════════════════════════════
// PROFIL
// ═══════════════════════════════════════════════════════════════════

export interface ProfileScreenProps {
  fullName: string;
  phone?: string | null;
  neighborhoodName?: string | null;
  activeRole: string | undefined;
  /**
   * Profilni tahrirlash tugmasi ko'rinadimi. FAQAT mijozда `true`:
   * kuryer/do'konchining ma'lumoti admin yozuvidan keladi va o'zi
   * o'zgartira olmaydi (uni SUPER_ADMIN boshqaradi).
   */
  canEdit: boolean;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onEdit: () => void;
  /**
   * Taklif kodi ekrani — FAQAT mijozda beriladi.
   *
   * `INVITE_REDEEM` ruxsati faqat `CUSTOMER` da bor
   * (`packages/shared/src/permissions/permissions.ts`). Kuryer yoki
   * do'kon egasiga bu tugmani ko'rsatish yolg'on va'da bo'lardi:
   * u kodni kiritadi va serverdan 403 oladi.
   */
  onOpenInvite?: () => void;
  onOpenBalance?: () => void;
  /** Daromad/savdo statistikasi — faqat kuryer va do'konda ko'rinadi. */
  onOpenEarnings?: () => void;
}

export function ProfileScreen({
  fullName,
  phone,
  neighborhoodName,
  activeRole,
  canEdit,
  loading,
  error,
  onRetry,
  onEdit,
  onOpenInvite,
  onOpenBalance,
  onOpenEarnings,
}: ProfileScreenProps) {
  if (error) {
    return (
      <Screen>
        <h1 className="app-top__greeting">Profil</h1>
        <ErrorState description={error ?? undefined} onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <h1 className="app-top__greeting">Profil</h1>

      <Card>
        <div className="qd-spread" style={{ alignItems: 'flex-start' }}>
          <div className="qd-stack">
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-title)', fontWeight: 600 }}>
              {fullName}
            </span>
            {phone && (
              <span className="qd-muted" data-selectable>
                {formatPhone(phone)}
              </span>
            )}
            {neighborhoodName && (
              <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
                {neighborhoodName}
              </span>
            )}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={onEdit}
              title="Profilni tahrirlash"
              aria-label="Profilni tahrirlash"
              style={{
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid var(--border)',
                borderRadius: '50%',
                width: 36,
                height: 36,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--brand)',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
                padding: 0,
                flexShrink: 0,
              }}
            >
              <Glyph.Edit />
            </button>
          )}
        </div>
      </Card>

      <Section title="Rolingiz">
        {loading ? (
          <>
            <LoadingAnnouncer />
            <Card>
              <ListSkeleton rows={1} />
            </Card>
          </>
        ) : !activeRole ? (
          <EmptyState
            icon={<Glyph.Key />}
            title="Sizda faol rol yo'q"
            description="Do'kon egasi yoki kuryer bo'lish uchun administratordan olgan taklif kodini kiriting."
            action={
              onOpenInvite
                ? { label: 'Taklif kodini kiritish', onClick: onOpenInvite }
                : undefined
            }
          />
        ) : (
          // Rolni foydalanuvchi o'zi tanlamaydi va almashtira olmaydi —
          // shuning uchun bu ro'yxat emas, oddiy ko'rsatkich.
          <Card>
            <div className="qd-spread">
              <span style={{ fontWeight: 600 }}>{roleLabel(activeRole)}</span>
              <Badge tone="go" dot>
                Faol
              </Badge>
            </div>
          </Card>
        )}
      </Section>

      <Section>
        {onOpenInvite && (
          <Button block onClick={onOpenInvite}>
            Taklif kodini kiritish
          </Button>
        )}
        {onOpenEarnings && (
          <Button block onClick={onOpenEarnings}>
            {activeRole === 'STORE_OWNER' ? 'Savdo statistikasi' : 'Daromadim'}
          </Button>
        )}
        {onOpenBalance && (
          <Button block onClick={onOpenBalance}>
            Balans
          </Button>
        )}
      </Section>
    </Screen>
  );
}
