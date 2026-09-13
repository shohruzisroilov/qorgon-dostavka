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
    <nav className="tabbar">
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
            className={active ? 'tabbar__item tabbar__item--active' : 'tabbar__item'}
          >
            <span className="tabbar__icon">
              <tab.Icon />
            </span>
            <span className="tabbar__label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
