import type { AppRoute } from '@hydroledger/shared';
import { visibleNavRoutes } from '@hydroledger/shared';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { t, type MessageKey } from '@/lib/i18n';
import { useSessionStore } from '@/store/session';

const PATH: Record<AppRoute, string> = {
  overview: '/',
  flow: '/flow',
  alerts: '/alerts',
  quotas: '/quotas',
  ledger: '/ledger',
  valves: '/valves',
  reports: '/reports',
  admin: '/admin',
};

const LABEL: Record<AppRoute, MessageKey> = {
  overview: 'nav.overview',
  flow: 'nav.flow',
  alerts: 'nav.alerts',
  quotas: 'nav.quotas',
  ledger: 'nav.ledger',
  valves: 'nav.valves',
  reports: 'nav.reports',
  admin: 'nav.admin',
};

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const role = useSessionStore((s) => s.role);
  const routes = visibleNavRoutes(role);

  return (
    <aside
      className={[
        'flex shrink-0 flex-col border-r border-border bg-bg transition-[width] duration-200',
        collapsed ? 'w-14' : 'w-52',
      ].join(' ')}
    >
      <button
        type="button"
        onClick={onToggle}
        className="flex h-10 items-center justify-center border-b border-border text-text-2 hover:text-accent"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {collapsed ? '»' : '«'}
      </button>
      <nav className="flex flex-1 flex-col gap-0.5 p-2" aria-label="Primary">
        {routes.map((route) => (
          <NavLink
            key={route}
            to={PATH[route]}
            end={route === 'overview'}
            title={t(LABEL[route])}
            className={({ isActive }) =>
              [
                'flex items-center gap-3 rounded-btn px-3 py-2 text-sm transition-colors',
                collapsed ? 'justify-center px-2' : '',
                isActive
                  ? 'border-l-2 border-accent bg-surface text-accent'
                  : 'border-l-2 border-transparent text-text-2 hover:bg-surface hover:text-text',
                isActive && !collapsed ? 'pl-[10px]' : '',
              ].join(' ')
            }
          >
            <NavIcon route={route} />
            {!collapsed ? <span>{t(LABEL[route])}</span> : null}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

function NavIcon({ route }: { route: AppRoute }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  const icons: Record<AppRoute, ReactNode> = {
    overview: (
      <svg {...common}>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </svg>
    ),
    flow: (
      <svg {...common}>
        <path d="M4 14c3-6 5-6 8 0s5 6 8 0" />
        <path d="M4 18c3-6 5-6 8 0s5 6 8 0" />
      </svg>
    ),
    alerts: (
      <svg {...common}>
        <path d="M12 3 20 19H4L12 3Z" />
        <path d="M12 10v4" />
        <path d="M12 16.5h.01" />
      </svg>
    ),
    quotas: (
      <svg {...common}>
        <path d="M4 20V10" />
        <path d="M10 20V4" />
        <path d="M16 20v-7" />
        <path d="M22 20H2" />
      </svg>
    ),
    ledger: (
      <svg {...common}>
        <path d="M7 3h10v18H7z" />
        <path d="M10 7h4" />
        <path d="M10 11h4" />
        <path d="M10 15h3" />
      </svg>
    ),
    valves: (
      <svg {...common}>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v4" />
        <path d="M12 17v4" />
        <path d="M3 12h4" />
        <path d="M17 12h4" />
      </svg>
    ),
    reports: (
      <svg {...common}>
        <path d="M6 3h9l3 3v15H6z" />
        <path d="M15 3v3h3" />
        <path d="M9 13h6" />
        <path d="M9 17h6" />
      </svg>
    ),
    admin: (
      <svg {...common}>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5" />
      </svg>
    ),
  };

  return <span className="inline-flex shrink-0">{icons[route]}</span>;
}
