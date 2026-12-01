import { useState } from 'react';
import { closeCauseLabel, type SectorId } from '@hydroledger/shared';
import { hasPermission } from '@hydroledger/shared';
import { Button, Card, Chip, Modal, Skeleton } from '@/components/ui';
import { useDashboard, useDashboardActions } from '@/data/hooks';
import { useSessionStore } from '@/store/session';
import { formatRelativeTime } from '@/lib/format';
import { localSectorId } from '@/lib/localSector';

export function ValvesPage() {
  const { data, isLoading } = useDashboard();
  const role = useSessionStore((s) => s.role);
  const { openValve } = useDashboardActions();
  const [pending, setPending] = useState<SectorId | null>(null);
  const canActuate = hasPermission(role, 'action:valve:isolate');
  const localId = localSectorId();

  if (isLoading || !data) return <Skeleton className="h-64" />;

  return (
    <div className="space-y-4">
      <h1 className="font-sans text-sm font-medium uppercase tracking-label">Valves</h1>
      {data.awaitingOwnerReset ? (
        <p className="text-sm text-alert" role="status">
          Awaiting on-chain owner reset for <span className="font-mono">{localId}</span>.
        </p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        {data.sectors.map((s) => {
          const isLocal = s.id === localId;
          const cause = s.closeCause !== 0 ? `Cause ${closeCauseLabel(s.closeCause)}` : null;
          // Prefer alert detectedAt (stable). Avoid sector.lastUpdated — MQTT was resetting
          // it to "now" every few seconds and the "· 3d ago" suffix danced on/off.
          const closedAt =
            data.alerts.find(
              (a) =>
                a.sectorId === s.id &&
                ((s.closeCause === 1 && a.reason === 'ANOMALY_DETECTED') ||
                  (s.closeCause === 2 && a.reason === 'QUOTA_EXCEEDED')),
            )?.detectedAt ?? null;
          const when = cause && closedAt ? formatRelativeTime(closedAt) : null;
          const meta = [cause, when].filter(Boolean).join(' · ');
          const closed = s.isValveClosed;
          const awaiting = closed && (data.awaitingOwnerReset || s.closeCause !== 0);

          return (
            <Card key={s.id} className={`space-y-3 ${closed ? 'opacity-90' : ''}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ValveGlyph closed={closed} breath={awaiting && isLocal} />
                  <p className="font-mono text-lg">{s.id}</p>
                </div>
                <Chip accent={closed}>{closed ? 'CLOSED' : 'OPEN'}</Chip>
              </div>
              {meta ? <p className="text-xs text-text-2">{meta}</p> : null}
              {canActuate && isLocal ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!closed}
                  onClick={() => setPending(s.id)}
                >
                  Open
                </Button>
              ) : null}
            </Card>
          );
        })}
      </div>

      <Modal
        open={!!pending}
        title="Open valve"
        onClose={() => setPending(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!pending) return;
                void openValve(pending);
                setPending(null);
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-2">
          Requests reopen via MQTT <code>OPEN_VALVE</code>. This sector stays locked until Laptop A
          owner-reset lands and the chain shows the valve OPEN.
        </p>
      </Modal>
    </div>
  );
}

function ValveGlyph({ closed, breath }: { closed: boolean; breath: boolean }) {
  return (
    <span className="relative inline-flex h-9 w-9 items-center justify-center" aria-hidden>
      {breath ? (
        <span className="valve-breath absolute inset-0 rounded-full border border-alert" />
      ) : null}
      <svg
        viewBox="0 0 24 24"
        className={`h-7 w-7 ${closed ? 'valve-closed text-alert' : 'valve-open text-accent'}`}
      >
        <rect
          x="4"
          y="4"
          width="16"
          height="16"
          rx="2"
          fill="var(--surface)"
          stroke="currentColor"
          strokeWidth="2"
        />
        <line
          x1="7"
          y1="12"
          x2="17"
          y2="12"
          stroke="currentColor"
          strokeWidth="2"
          className={closed ? undefined : undefined}
        />
      </svg>
    </span>
  );
}
