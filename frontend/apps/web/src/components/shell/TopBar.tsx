import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Chip } from '@/components/ui';
import { t } from '@/lib/i18n';
import { truncateHash } from '@/lib/format';
import { useSessionStore } from '@/store/session';
import { Logo } from './Logo';
import { ScenarioSwitcher } from './ScenarioSwitcher';
import { ThemePreviewSwitcher } from './ThemePreviewSwitcher';

export function TopBar() {
  const navigate = useNavigate();
  const role = useSessionStore((s) => s.role);
  const walletAddress = useSessionStore((s) => s.walletAddress);
  const connectWallet = useSessionStore((s) => s.connectWallet);
  const disconnectWallet = useSessionStore((s) => s.disconnectWallet);
  const activeAlertCount = useSessionStore((s) => s.activeAlertCount);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const onWalletClick = async () => {
    setMessage(null);
    if (walletAddress) {
      const ok = window.confirm('Disconnect wallet and return to citizen (read-only) view?');
      if (!ok) return;
      disconnectWallet();
      navigate('/', { replace: true });
      return;
    }
    setBusy(true);
    try {
      const result = await connectWallet();
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      navigate('/', { replace: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="relative flex h-14 shrink-0 items-center gap-4 border-b border-border bg-bg px-4">
      <Logo />

      <div className="ml-auto flex items-center gap-2">
        <ThemePreviewSwitcher />
        <ScenarioSwitcher />

        <button
          type="button"
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-btn border border-border text-text hover:border-accent"
          aria-label={t('topbar.notifications')}
          onClick={() => navigate('/alerts')}
        >
          <BellIcon />
          {activeAlertCount > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-btn bg-accent px-1 font-mono text-xs text-accent-ink">
              {activeAlertCount}
            </span>
          ) : null}
        </button>

        <Chip accent>
          <span className="uppercase tracking-label">{t(`role.${role}`)}</span>
        </Chip>

        <Button variant="outline" size="sm" onClick={() => void onWalletClick()} disabled={busy}>
          {walletAddress ? truncateHash(walletAddress) : t('topbar.connectWallet')}
        </Button>
      </div>

      {message ? (
        <p className="absolute right-4 top-14 z-20 max-w-sm rounded-btn border border-border bg-surface px-3 py-2 font-mono text-sm text-text shadow-panel">
          {message}
        </p>
      ) : null}
    </header>
  );
}

function BellIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M8 1.5a3.5 3.5 0 0 0-3.5 3.5v2.2L3 9.5h10l-1.5-2.3V5A3.5 3.5 0 0 0 8 1.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path d="M6.5 12a1.5 1.5 0 0 0 3 0" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}
