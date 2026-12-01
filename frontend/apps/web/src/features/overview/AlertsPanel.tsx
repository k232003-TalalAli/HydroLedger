import type { Alert, SectorId } from '@hydroledger/shared';
import { hasPermission, type Role } from '@hydroledger/shared';
import { Button, Card, Chip, StatusGlyph } from '@/components/ui';
import { formatRelativeTime, truncateHash } from '@/lib/format';
import { isAlertAcknowledgedIn } from '@/lib/alertAck';
import { useSessionStore } from '@/store/session';

export type AlertsPanelVariant = 'overview' | 'page';

interface AlertsPanelProps {
  alerts: Alert[];
  role: Role;
  variant: AlertsPanelVariant;
  localSectorId: SectorId;
  /** True when local sector valve is closed (on-chain or Isolate pending). */
  localValveClosed: boolean;
  onAcknowledge?: (alertId: string) => void;
  onIsolate?: (sectorId: SectorId) => void;
  onOpenValve?: (sectorId: SectorId) => void;
  onDetails?: (alert: Alert) => void;
}

export function AlertsPanel({
  alerts,
  role,
  variant,
  localSectorId,
  localValveClosed,
  onAcknowledge,
  onIsolate,
  onOpenValve,
  onDetails,
}: AlertsPanelProps) {
  const acknowledgedAlertIds = useSessionStore((s) => s.acknowledgedAlertIds);
  const canAck = variant === 'overview' && hasPermission(role, 'action:alert:acknowledge') && onAcknowledge;
  const canIsolate = variant === 'page' && hasPermission(role, 'action:valve:isolate') && onIsolate;
  const canOpen = variant === 'page' && hasPermission(role, 'action:valve:isolate') && onOpenValve;
  const sorted = [...alerts].sort(
    (a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime(),
  );

  return (
    <Card className="space-y-3">
      <h2 className="label-caps text-text">{variant === 'overview' ? 'Active alerts' : 'Alerts'}</h2>
      {sorted.length === 0 ? (
        <p className="text-sm text-text-2">
          {variant === 'overview' ? 'No active alerts.' : 'No alerts.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {sorted.map((a) => {
            const isLocal = a.sectorId === localSectorId;
            const acked = isAlertAcknowledgedIn(a, acknowledgedAlertIds);
            const showIsolate = Boolean(canIsolate && isLocal && !localValveClosed);
            const showOpen = Boolean(canOpen && isLocal && localValveClosed);
            return (
              <li
                key={a.id}
                className={[
                  'rounded-card border border-border bg-bg p-3',
                  a.severity === 'critical' && a.status === 'active' && variant === 'overview' && !acked
                    ? 'animate-pulse-critical border-alert'
                    : '',
                  acked && variant === 'page' ? 'opacity-80' : '',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-start gap-2">
                  <StatusGlyph
                    status={a.severity === 'critical' ? 'critical' : 'warning'}
                    showLabel={false}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-sans text-sm font-medium text-text">{a.title}</p>
                    <p className="mt-1 font-mono text-xs text-text-2">
                      {a.measuredDeltaQ != null && a.leakThreshold != null
                        ? `ΔQ ${a.measuredDeltaQ.toFixed(1)} > ε ${a.leakThreshold.toFixed(1)} · `
                        : ''}
                      {formatRelativeTime(a.detectedAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {a.txHash ? (
                        <Chip accent>On-chain {truncateHash(a.txHash)}</Chip>
                      ) : (
                        <Chip>Pending on-chain</Chip>
                      )}
                      {acked ? <Chip>Acknowledged</Chip> : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {canAck ? (
                      <Button size="sm" onClick={() => onAcknowledge(a.id)}>
                        Acknowledge
                      </Button>
                    ) : null}
                    {showIsolate ? (
                      <Button size="sm" onClick={() => void onIsolate?.(a.sectorId)}>
                        Isolate
                      </Button>
                    ) : null}
                    {showOpen ? (
                      <Button size="sm" onClick={() => void onOpenValve?.(a.sectorId)}>
                        Open valve
                      </Button>
                    ) : null}
                    {variant === 'page' && onDetails ? (
                      <Button variant="ghost" size="sm" onClick={() => onDetails(a)}>
                        Details
                      </Button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
