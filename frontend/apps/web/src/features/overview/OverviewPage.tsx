import { hasPermission } from '@hydroledger/shared';
import { useMemo } from 'react';
import { Skeleton, Chip } from '@/components/ui';
import { useDashboard, useDashboardActions } from '@/data/hooks';
import { useSessionStore } from '@/store/session';
import { localSectorId } from '@/lib/localSector';
import { AlertsPanel } from './AlertsPanel';
import { EventsFeed } from './EventsFeed';
import { KpiStrip } from './KpiStrip';
import { LiveFlowChart } from './LiveFlowChart';
import { QuotaBars } from './QuotaBars';
import { TopologyMap } from './TopologyMap';

export function OverviewPage() {
  const { data, isLoading } = useDashboard();
  const role = useSessionStore((s) => s.role);
  const isAlertAcknowledged = useSessionStore((s) => s.isAlertAcknowledged);
  const { selectSector, acknowledgeAlert } = useDashboardActions();
  const localId = localSectorId();
  const canAck = hasPermission(role, 'action:alert:acknowledge');

  const unackedActive = useMemo(
    () =>
      (data?.alerts ?? []).filter(
        (a) => a.status === 'active' && !isAlertAcknowledged(a.id),
      ),
    [data, isAlertAcknowledged],
  );

  const localSector = data?.sectors.find((s) => s.id === localId);
  const localValveClosed = Boolean(localSector?.isValveClosed);

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-48" />
        <div className="grid gap-3 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-sans text-sm font-medium uppercase tracking-label text-text">
          Overview
        </h1>
        <Chip accent>LIVE</Chip>
      </div>

      <KpiStrip kpis={data.kpis} />

      <TopologyMap
        sectors={data.sectors}
        leakThreshold={data.kpis.leakThresholdLpm}
        selectedSectorId={localId}
        localSectorId={localId}
        onSelect={(id) => selectSector(id)}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <AlertsPanel
          variant="overview"
          alerts={unackedActive}
          role={role}
          localSectorId={localId}
          localValveClosed={localValveClosed}
          onAcknowledge={canAck ? acknowledgeAlert : undefined}
        />
        <LiveFlowChart
          series={data.flowSeries.filter((s) => !s.sectorId || s.sectorId === localId)}
          leakThreshold={data.kpis.leakThresholdLpm}
          title={`Live flow · ${localId}`}
          showThreshold={false}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <QuotaBars sectors={data.sectors} />
        <EventsFeed events={data.events} />
      </div>
    </div>
  );
}
