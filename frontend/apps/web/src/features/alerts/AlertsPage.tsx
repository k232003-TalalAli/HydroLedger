import { useMemo, useState } from 'react';
import type { Alert } from '@hydroledger/shared';
import { hasPermission } from '@hydroledger/shared';
import { Modal, Skeleton } from '@/components/ui';
import { AlertsPanel } from '@/features/overview/AlertsPanel';
import { useDashboard, useDashboardActions } from '@/data/hooks';
import { useSessionStore } from '@/store/session';
import { localSectorId } from '@/lib/localSector';

export function AlertsPage() {
  const { data, isLoading } = useDashboard();
  const role = useSessionStore((s) => s.role);
  const isAlertAcknowledged = useSessionStore((s) => s.isAlertAcknowledged);
  const { openValve, acknowledgeAlert } = useDashboardActions();
  const [detail, setDetail] = useState<Alert | null>(null);
  const localId = localSectorId();
  const canActuate = hasPermission(role, 'action:valve:isolate');
  const canAck = hasPermission(role, 'action:alert:acknowledge');

  const unackedActive = useMemo(
    () =>
      (data?.alerts ?? []).filter(
        (a) => a.status === 'active' && !isAlertAcknowledged(a.id),
      ),
    [data, isAlertAcknowledged],
  );

  const acked = useMemo(
    () => (data?.alerts ?? []).filter((a) => isAlertAcknowledged(a.id)),
    [data, isAlertAcknowledged],
  );

  if (isLoading || !data) return <Skeleton className="h-64" />;

  const localValveClosed = Boolean(data.sectors.find((s) => s.id === localId)?.isValveClosed);

  return (
    <div className="space-y-4">
      <h1 className="font-sans text-sm font-medium uppercase tracking-label">Alerts</h1>
      {data.awaitingOwnerReset ? (
        <p className="text-sm text-text-2" role="status">
          Open requested — waiting for on-chain reopen of{' '}
          <span className="font-mono">{localId}</span>.
        </p>
      ) : null}

      <AlertsPanel
        variant="overview"
        alerts={unackedActive}
        role={role}
        localSectorId={localId}
        localValveClosed={localValveClosed}
        onAcknowledge={canAck ? acknowledgeAlert : undefined}
      />

      <AlertsPanel
        variant="inbox"
        alerts={acked}
        role={role}
        localSectorId={localId}
        localValveClosed={localValveClosed}
        onOpenValve={canActuate ? openValve : undefined}
        onDetails={setDetail}
      />

      <Modal open={!!detail} title="Alert details" onClose={() => setDetail(null)}>
        {detail ? (
          <pre className="overflow-auto font-mono text-xs">{JSON.stringify(detail, null, 2)}</pre>
        ) : null}
      </Modal>
    </div>
  );
}
