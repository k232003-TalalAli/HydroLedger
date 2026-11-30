import type { Alert } from '@hydroledger/shared';

interface CriticalBannerProps {
  alert: Alert | null;
  onAction?: () => void;
  actionLabel?: string;
}

export function CriticalBanner({
  alert,
  onAction,
  actionLabel = 'Open valve',
}: CriticalBannerProps) {
  if (!alert || alert.status !== 'active' || alert.severity !== 'critical') return null;

  return (
    <div
      className="flex flex-wrap items-center gap-3 border-b px-4 py-2"
      style={{
        backgroundColor: 'var(--alert)',
        color: 'var(--alert-ink)',
        borderColor: 'var(--alert)',
      }}
      role="alert"
      aria-live="assertive"
    >
      <span className="font-sans text-[11px] font-bold uppercase tracking-label">Critical</span>
      <p className="flex-1 text-sm">
        {alert.reason === 'ANOMALY_DETECTED'
          ? `Leak anomaly (${alert.sectorId}). ${alert.txHash ? 'Logged on-chain.' : 'Pending on-chain.'}`
          : alert.title}
      </p>
      {onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex h-8 items-center rounded-btn border border-alert-ink bg-alert-ink px-3 font-sans text-xs font-medium text-alert hover:opacity-90"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
