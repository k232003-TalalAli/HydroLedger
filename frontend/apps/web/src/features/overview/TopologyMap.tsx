import type { SectorId, SectorStateView } from '@hydroledger/shared';
import { formatLpm } from '@/lib/format';
import { Card, Chip, StatusGlyph } from '@/components/ui';

interface TopologyMapProps {
  sectors: SectorStateView[];
  leakThreshold: number;
  selectedSectorId: string;
  /** Only this sector card is clickable (local laptop). */
  localSectorId: SectorId;
  onSelect: (id: SectorStateView['id']) => void;
}

export function TopologyMap({
  sectors,
  leakThreshold,
  selectedSectorId,
  localSectorId,
  onSelect,
}: TopologyMapProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="label-caps text-text">Sectors</h2>
        <p className="font-mono text-xs text-text-2">Sector_A / B / C</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {sectors.map((s) => {
          const leaking = s.deltaQLpm > leakThreshold || s.closeCause === 1;
          const selected = s.id === selectedSectorId;
          const selectable = s.id === localSectorId;
          const inner = (
            <Card
              className={[selected ? 'ring-2 ring-accent' : '', !selectable ? 'opacity-80' : '']
                .filter(Boolean)
                .join(' ')}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-sm font-bold">{s.name}</p>
                <StatusGlyph
                  status={
                    s.status === 'stale' || s.status === 'offline'
                      ? 'stale'
                      : leaking
                        ? s.isValveClosed
                          ? 'critical'
                          : 'warning'
                        : 'normal'
                  }
                  showLabel={false}
                />
              </div>
              <p className="mt-2 font-mono text-xs text-text-2">Upstream</p>
              <p className="font-mono text-lg">{formatLpm(s.upstreamFlowLpm)} L/min</p>
              <p className="mt-2 font-mono text-xs text-text-2">Downstream</p>
              <p className="font-mono text-lg">{formatLpm(s.downstreamFlowLpm)} L/min</p>
              <div className="mt-3 flex flex-wrap gap-1">
                <Chip accent={s.isValveClosed}>
                  Valve {s.isValveClosed ? 'CLOSED' : 'OPEN'}
                </Chip>
              </div>
            </Card>
          );

          if (!selectable) {
            return (
              <div key={s.id} aria-disabled>
                {inner}
              </div>
            );
          }

          return (
            <button key={s.id} type="button" onClick={() => onSelect(s.id)} className="text-left">
              {inner}
            </button>
          );
        })}
      </div>
    </div>
  );
}
