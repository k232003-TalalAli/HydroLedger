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
        <p className="text-sm text-accent" role="status">
          Awaiting on-chain owner reset for <span className="font-mono">{localId}</span>.
        </p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-3">
        {data.sectors.map((s) => {
          const isLocal = s.id === localId;
          const cause = s.closeCause !== 0 ? `Cause ${closeCauseLabel(s.closeCause)}` : null;
          // Skip sub-minute stamps — local MQTT lastUpdated churn made Sector_C flicker.
          const ageMs = s.lastUpdated ? Date.now() - new Date(s.lastUpdated).getTime() : 0;
          const when =
            cause && s.lastUpdated && ageMs >= 60_000
              ? formatRelativeTime(s.lastUpdated)
              : null;
          const meta = [cause, when].filter(Boolean).join(' · ');

          return (
            <Card key={s.id} className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-mono text-lg">{s.id}</p>
                <Chip accent={s.isValveClosed}>{s.isValveClosed ? 'CLOSED' : 'OPEN'}</Chip>
              </div>
              {meta ? <p className="text-xs text-text-2">{meta}</p> : null}
              {canActuate && isLocal ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!s.isValveClosed}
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
