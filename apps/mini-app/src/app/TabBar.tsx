import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Routes } from '../routes';

// NAVIGATSIYA
// ═══════════════════════════════════════════════════════════════════

/**
 * Pastki navigatsiya.
 *
 * Telegram'ning `MainButton`i ekranning asosiy amalini oladi, shuning
 * uchun bu yerda faqat ekranlar orasidagi o'tish qoladi.
 */
export function TabBar({ chip }: { chip: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  const tabs = [
    { path: Routes.home, label: 'Asosiy' },
    { path: Routes.history, label: 'Tarix' },
    { path: Routes.profile, label: 'Profil' },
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
        alignItems: 'center',
        justifyContent: 'space-around',
        gap: 'var(--sp-2)',
        padding: 'var(--sp-2) var(--sp-4) calc(var(--tg-bottom) + var(--sp-2))',
        background: 'var(--surface)',
        borderTop: '1px solid var(--border)',
        zIndex: 90,
      }}
    >
      {chip}
      {tabs.map((tab) => {
        const active = location.pathname === tab.path;
        return (
          <button
            key={tab.path}
            type="button"
            onClick={() => navigate(tab.path)}
            aria-current={active ? 'page' : undefined}
            style={{
              background: 'none',
              border: 'none',
              minHeight: 44,
              padding: '0 var(--sp-2)',
              fontFamily: 'var(--font-display)',
              fontSize: 'var(--text-label)',
              fontWeight: 600,
              color: active ? 'var(--brand)' : 'var(--ink-muted)',
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
