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
  Sheet,
} from '@qorgon/design';
import { Glyph } from './shared';
import { confirmAction, haptic } from '../telegram/telegram';

export interface RoleOption {
  role: string;
  /** Do'kon yoki mahalla nomi — bir odamda bir necha rol bo'lishi mumkin. */
  context?: string | null;
  status: 'ACTIVE' | 'PENDING' | 'BLOCKED';
}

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
  roles: RoleOption[];
  activeRole: string | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSwitchRole: (role: string) => void;
  onOpenInvite: () => void;
  onOpenBalance?: () => void;
  onLogout: () => void;
}

export function ProfileScreen({
  fullName,
  phone,
  neighborhoodName,
  roles,
  activeRole,
  loading,
  error,
  onRetry,
  onSwitchRole,
  onOpenInvite,
  onOpenBalance,
  onLogout,
}: ProfileScreenProps) {
  if (error) {
    return (
      <Screen>
        <h1 className="app-top__greeting">Profil</h1>
        <ErrorState onRetry={onRetry} />
      </Screen>
    );
  }

  return (
    <Screen>
      <h1 className="app-top__greeting">Profil</h1>

      <Card>
        <div className="qd-stack">
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-title)', fontWeight: 600 }}>
            {fullName}
          </span>
          {phone && (
            <span className="qd-muted" data-selectable>
              {phone}
            </span>
          )}
          {neighborhoodName && (
            <span className="qd-muted" style={{ fontSize: 'var(--text-label)' }}>
              {neighborhoodName}
            </span>
          )}
        </div>
      </Card>

      <Section title="Rollaringiz">
        {loading ? (
          <>
            <LoadingAnnouncer />
            <Card>
              <ListSkeleton rows={3} />
            </Card>
          </>
        ) : roles.length === 0 ? (
          <EmptyState
            icon={<Glyph.Key />}
            title="Sizda faol rol yo'q"
            description="Do'kon egasi yoki kuryer bo'lish uchun administratordan olgan taklif kodini kiriting."
            action={{ label: 'Taklif kodini kiritish', onClick: onOpenInvite }}
          />
        ) : (
          <Card>
            {roles.map((r) => (
              <button
                key={`${r.role}-${r.context ?? ''}`}
                type="button"
                className="qd-row"
                disabled={r.status !== 'ACTIVE' || r.role === activeRole}
                onClick={() => {
                  haptic.tap();
                  onSwitchRole(r.role);
                }}
                style={{
                  width: '100%',
                  background: 'none',
                  border: 'none',
                  borderBottom: '1px solid var(--border)',
                  cursor: r.status === 'ACTIVE' && r.role !== activeRole ? 'pointer' : 'default',
                  textAlign: 'left',
                }}
              >
                <span className="qd-stack" style={{ gap: 3, alignItems: 'flex-start' }}>
                  <span style={{ fontWeight: 600 }}>{roleLabel(r.role)}</span>
                  {r.context && (
                    <span className="qd-muted" style={{ fontSize: 'var(--text-caption)' }}>
                      {r.context}
                    </span>
                  )}
                </span>

                {r.role === activeRole ? (
                  <Badge tone="go" dot>
                    Faol
                  </Badge>
                ) : r.status === 'ACTIVE' ? (
                  <Glyph.Chevron />
                ) : (
                  <Badge tone={r.status === 'BLOCKED' ? 'stop' : 'wait'}>
                    {r.status === 'BLOCKED' ? 'Bloklangan' : 'Tasdiq kutilmoqda'}
                  </Badge>
                )}
              </button>
            ))}
          </Card>
        )}
      </Section>

      <Section>
        <Button block onClick={onOpenInvite}>
          Taklif kodini kiritish
        </Button>
        {onOpenBalance && (
          <Button block onClick={onOpenBalance}>
            Balans
          </Button>
        )}
        <Button
          variant="danger"
          block
          onClick={async () => {
            const ok = await confirmAction('Hisobdan chiqilsinmi?');
            if (ok) onLogout();
          }}
        >
          Chiqish
        </Button>
      </Section>
    </Screen>
  );
}

// ═══════════════════════════════════════════════════════════════════
// ROL ALMASHTIRGICH
// ═══════════════════════════════════════════════════════════════════

/**
 * Rol almashtirish — alohida sahifa emas, pastdan chiquvchi panel.
 *
 * Bu tez-tez bajariladigan amal (do'konchi kunda bir necha marta
 * mijozga o'tadi). To'liq sahifa navigatsiyasi uni kerakligidan
 * sekinroq qiladi.
 */
export function RoleSwitcherSheet({
  open,
  roles,
  activeRole,
  error,
  onClose,
  onSelect,
}: {
  open: boolean;
  roles: RoleOption[];
  activeRole: string | undefined;
  error?: string | null;
  onClose: () => void;
  onSelect: (role: string) => void;
}) {
  return (
    <Sheet open={open} title="Rolni almashtirish" onClose={onClose}>
      {error && (
        <p style={{ color: 'var(--stop)', fontSize: 'var(--text-label)', marginBottom: 'var(--sp-3)' }} role="alert">
          {error}
        </p>
      )}

      <div className="qd-stack">
        {roles
          .filter((r) => r.status === 'ACTIVE')
          .map((r) => (
            <button
              key={`${r.role}-${r.context ?? ''}`}
              type="button"
              className="qd-card qd-card--interactive"
              onClick={() => {
                haptic.tap();
                onSelect(r.role);
              }}
            >
              <div className="qd-spread">
                <span className="qd-stack" style={{ gap: 3, alignItems: 'flex-start' }}>
                  <span style={{ fontWeight: 600 }}>{roleLabel(r.role)}</span>
                  {r.context && (
                    <span className="qd-muted" style={{ fontSize: 'var(--text-caption)' }}>
                      {r.context}
                    </span>
                  )}
                </span>
                {r.role === activeRole && (
                  <Badge tone="go" dot>
                    Faol
                  </Badge>
                )}
              </div>
            </button>
          ))}
      </div>
    </Sheet>
  );
}
