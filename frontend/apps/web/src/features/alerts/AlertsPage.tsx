import { useCallback, useState } from 'react';
import type { Alert, SectorId } from '@hydroledger/shared';
import { hasPermission } from '@hydroledger/shared';
import { ActionToast, Modal, Skeleton, type ActionToastTone } from '@/components/ui';
import { AlertsPanel } from '@/features/overview/AlertsPanel';
import { useDashboard, useDashboardActions } from '@/data/hooks';
import { useSessionStore } from '@/store/session';
import { localSectorId } from '@/lib/localSector';

export function AlertsPage() {
  const { data, isLoading } = useDashboard();
  const role = useSessionStore((s) => s.role);
  const { openValve, closeValve } = useDashboardActions();
  const [detail, setDetail] = useState<Alert | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    tone: ActionToastTone;
  } | null>(null);
  const localId = localSectorId();
  const canActuate = hasPermission(role, 'action:valve:isolate');

  const dismissToast = useCallback(() => setToast(null), []);

  const showToast = (message: string, tone: ActionToastTone) => {
    setToast({ id: Date.now(), message, tone });
  };

  const runIsolate = async (sectorId: SectorId) => {
    try {
      await closeValve(sectorId);
      showToast(`Isolate sent for ${sectorId}. Waiting for on-chain confirm.`, 'info');
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const runOpen = async (sectorId: SectorId) => {
    try {
      await openValve(sectorId);
      showToast(`Open requested for ${sectorId}.`, 'info');
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  if (isLoading || !data) return <Skeleton className="h-64" />;

  const localValveClosed = Boolean(data.sectors.find((s) => s.id === localId)?.isValveClosed);

  return (
    <div className="space-y-4">
      <ActionToast
        key={toast?.id ?? 'idle'}
        message={toast?.message ?? null}
        tone={toast?.tone ?? 'info'}
        onDismiss={dismissToast}
      />

      <h1 className="font-sans text-sm font-medium uppercase tracking-label">Alerts</h1>
      {data.awaitingOwnerReset ? (
        <p className="text-sm text-text-2" role="status">
          Open requested — waiting for on-chain reopen of{' '}
          <span className="font-mono">{localId}</span>.
        </p>
      ) : null}

      <AlertsPanel
        variant="page"
        alerts={data.alerts}
        role={role}
        localSectorId={localId}
        localValveClosed={localValveClosed}
        onIsolate={canActuate ? runIsolate : undefined}
        onOpenValve={canActuate ? runOpen : undefined}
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
