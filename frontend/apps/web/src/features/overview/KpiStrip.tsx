import type { OverviewKpis } from '@hydroledger/shared';
import { Card, StatusGlyph } from '@/components/ui';
import { formatLpm } from '@/lib/format';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

interface KpiStripProps {
  kpis: OverviewKpis;
}

export function KpiStrip({ kpis }: KpiStripProps) {
  const lossWarn = kpis.totalDeltaQLpm > kpis.leakThresholdLpm;

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-live="polite">
      <Kpi label="Upstream" value={kpis.totalUpstreamLpm} format="lpm" unit="L/min" />
      <Kpi label="Downstream" value={kpis.totalDownstreamLpm} format="lpm" unit="L/min" />
      <Kpi
        label="ΔQ loss"
        value={kpis.totalDeltaQLpm}
        format="lpm"
        unit="L/min"
        warning={lossWarn}
      />
      <Kpi
        label="Active alerts"
        value={kpis.activeAlerts}
        format="int"
        unit={`${kpis.criticalAlerts} critical · ${kpis.warningAlerts} warning`}
        hazard={kpis.criticalAlerts > 0}
      />
      <Kpi
        label="Sectors online"
        value={kpis.sectorsOnline}
        format="int"
        displayOverride={`${kpis.sectorsOnline}/${kpis.sectorsTotal}`}
        unit={kpis.valvesClosed > 0 ? `${kpis.valvesClosed} valve closed` : 'all valves open'}
      />
    </div>
  );
}

function Kpi({
  label,
  value,
  unit,
  format,
  warning,
  hazard,
  displayOverride,
}: {
  label: string;
  value: number;
  unit: string;
  format: 'lpm' | 'int';
  warning?: boolean;
  hazard?: boolean;
  displayOverride?: string;
}) {
  const animated = useAnimatedNumber(value);
  const shown =
    displayOverride ?? (format === 'lpm' ? formatLpm(animated) : String(Math.round(animated)));

  return (
    <Card hazard={hazard} className="bento-tile">
      <div className="flex items-center justify-between gap-2">
        <p className="label-caps">{label}</p>
        {warning ? <StatusGlyph status="warning" showLabel={false} /> : null}
      </div>
      <p
        className={`mt-2 font-mono text-2xl font-bold tabular-nums ${warning ? 'text-alert' : 'text-text'}`}
      >
        {shown}
      </p>
      <p className="mt-1 text-xs text-text-2">{unit}</p>
    </Card>
  );
}
