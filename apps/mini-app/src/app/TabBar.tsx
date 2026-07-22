import { useLocation, useNavigate } from 'react-router-dom';
import { Routes } from '../routes';
import { haptic } from '../telegram/telegram';

// NAVIGATSIYA
// ═══════════════════════════════════════════════════════════════════

/** Chiziqli (outline) iconlar — stroke `currentColor` orqali rangni oladi. */
function HomeIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11.5 12 5l8 6.5" />
      <path d="M6 10v9h12v-9" />
      <path d="M10 19v-5h4v5" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

function ProfileIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c0-3.3 3.1-5.5 7-5.5s7 2.2 7 5.5" />
    </svg>
  );
}

/**
 * Pastki navigatsiya.
 *
 * Ekranning asosiy amali (ishni boshlash, buyurtma berish) endi sahifa
 * ichida, tepada. Shuning uchun pastda FAQAT navigatsiya qoladi va u
 * to'liq shu vazifaga bag'ishlanadi.
 */
export function TabBar() {
  const location = useLocation();
  const navigate = useNavigate();

  const tabs = [
    { path: Routes.home, label: 'Asosiy', Icon: HomeIcon },
    { path: Routes.history, label: 'Tarix', Icon: HistoryIcon },
    { path: Routes.profile, label: 'Profil', Icon: ProfileIcon },
  ];

  return (
    <nav
      style={{
        position: 'fixed',
        bottom: 0,
        left: '50%',
        transform: 'translateX(-50%)',
        width: '100%',
        maxWidth: 480,
        display: 'flex',
        alignItems: 'stretch',
        justifyContent: 'space-around',
        padding: 'var(--sp-2) var(--sp-3) calc(var(--tg-bottom) + var(--sp-2))',
        // Yarim shaffof + blur — zamonaviy, ostidagi kontent biroz ko'rinadi.
        background: 'color-mix(in srgb, var(--surface) 88%, transparent)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderTop: '1px solid var(--border)',
        zIndex: 90,
      }}
    >
      {tabs.map((tab) => {
        const active = location.pathname === tab.path;
        return (
          <button
            key={tab.path}
            type="button"
            onClick={() => {
              if (active) return;
              haptic.tap();
              navigate(tab.path);
            }}
            aria-current={active ? 'page' : undefined}
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              background: 'none',
              border: 'none',
              padding: '4px 0',
              color: active ? 'var(--brand)' : 'var(--ink-muted)',
              cursor: 'pointer',
              transition: 'color 160ms ease',
            }}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 56,
                height: 32,
                borderRadius: 999,
                background: active
                  ? 'rgba(30, 136, 229, 0.18)'
                  : 'transparent',
                boxShadow: active ? '0 0 12px rgba(30, 136, 229, 0.25)' : 'none',
                transition: 'background 180ms ease, box-shadow 180ms ease, transform 180ms ease',
                transform: active ? 'scale(1.04)' : 'scale(1)',
              }}
            >
              <tab.Icon />
            </span>
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'var(--text-caption, 11px)',
                fontWeight: active ? 700 : 500,
                letterSpacing: '0.01em',
                color: active ? 'var(--brand)' : 'var(--ink-muted)',
              }}
            >
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
