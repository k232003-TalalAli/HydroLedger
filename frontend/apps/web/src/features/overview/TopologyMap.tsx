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

/** Blueprint-style pipe schematic — flow dashes, leak ripple, valve close/breath. */
export function TopologyMap({
  sectors,
  leakThreshold,
  selectedSectorId,
  localSectorId,
  onSelect,
}: TopologyMapProps) {
  const ordered = (['Sector_A', 'Sector_B', 'Sector_C'] as const).map(
    (id) => sectors.find((s) => s.id === id) ?? null,
  );

  return (
    <Card padded={false} className="overflow-hidden">
      <div className="blueprint-grid flex items-baseline justify-between gap-2 border-b border-border px-4 py-2">
        <h2 className="label-caps text-text">Live topology</h2>
        <p className="font-mono text-xs text-text-2">Upstream_Master → A / B / C</p>
      </div>

      <div className="blueprint-grid px-2 py-2 md:px-3">
        <svg
          viewBox="0 0 720 128"
          className="mx-auto block h-auto w-full max-w-3xl text-border"
          role="img"
          aria-label="Sector pipe schematic"
        >
          {/* Trunk */}
          <line x1="36" y1="88" x2="150" y2="88" stroke="currentColor" strokeWidth="3" />
          <circle cx="36" cy="88" r="9" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
          <text
            x="36"
            y="112"
            textAnchor="middle"
            style={{ fontSize: 10, fontFamily: 'DM Mono, monospace', fill: 'var(--text-2)' }}
          >
            UP
          </text>

          {ordered.map((s, i) => {
            if (!s) return null;
            const x = 210 + i * 165;
            const leaking = s.deltaQLpm > leakThreshold || s.closeCause === 1;
            const closed = s.isValveClosed;
            const flow = Math.max(s.downstreamFlowLpm, s.upstreamFlowLpm);
            const dashDur =
              closed || flow < 0.05 ? 0 : Math.max(0.35, Math.min(2.4, 40 / Math.max(flow, 1)));
            const branchY = 88;
            const nodeY = 28;

            return (
              <g key={s.id}>
                <line
                  x1={150}
                  y1={branchY}
                  x2={x}
                  y2={branchY}
                  stroke="currentColor"
                  strokeWidth="2"
                  opacity={closed ? 0.35 : 1}
                />
                <line
                  x1={x}
                  y1={branchY}
                  x2={x}
                  y2={nodeY + 22}
                  stroke="currentColor"
                  strokeWidth="2"
                  opacity={closed ? 0.35 : 1}
                />

                {!closed && flow > 0.05 ? (
                  <line
                    x1={150}
                    y1={branchY}
                    x2={x}
                    y2={branchY}
                    stroke="var(--accent)"
                    strokeWidth="2"
                    strokeDasharray="6 10"
                    className="flow-dash"
                    style={{ animationDuration: `${dashDur}s` }}
                    opacity={0.85}
                  />
                ) : null}

                <g transform={`translate(${x}, ${branchY})`}>
                  {closed ? (
                    <circle
                      r="16"
                      fill="none"
                      stroke="var(--alert)"
                      strokeWidth="1.5"
                      className="valve-breath"
                      opacity={0.9}
                    />
                  ) : null}
                  <g
                    className={closed ? 'valve-closed' : 'valve-open'}
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  >
                    <rect
                      x="-9"
                      y="-9"
                      width="18"
                      height="18"
                      rx="2"
                      fill="var(--surface)"
                      stroke={closed ? 'var(--alert)' : 'var(--accent)'}
                      strokeWidth="2"
                    />
                    <line
                      x1="-5"
                      y1="0"
                      x2="5"
                      y2="0"
                      stroke={closed ? 'var(--alert)' : 'var(--text)'}
                      strokeWidth="2"
                    />
                  </g>
                </g>

                {leaking ? (
                  <g transform={`translate(${(150 + x) / 2}, ${branchY})`}>
                    <circle r="3.5" fill="var(--alert)" />
                    <circle r="7" fill="none" stroke="var(--alert)" className="leak-ripple" />
                    <circle
                      r="7"
                      fill="none"
                      stroke="var(--alert)"
                      className="leak-ripple"
                      style={{ animationDelay: '0.45s' }}
                    />
                  </g>
                ) : null}

                <rect
                  x={x - 42}
                  y={nodeY - 18}
                  width="84"
                  height="36"
                  rx="2"
                  fill="var(--surface)"
                  stroke={s.id === selectedSectorId ? 'var(--accent)' : 'var(--border)'}
                  strokeWidth={s.id === selectedSectorId ? 2 : 1}
                />
                <text
                  x={x}
                  y={nodeY - 2}
                  textAnchor="middle"
                  style={{ fontSize: 11, fontFamily: 'DM Mono, monospace', fill: 'var(--text)' }}
                >
                  {s.id.replace('Sector_', 'S_')}
                </text>
                <text
                  x={x}
                  y={nodeY + 12}
                  textAnchor="middle"
                  style={{ fontSize: 10, fontFamily: 'DM Mono, monospace', fill: 'var(--text-2)' }}
                >
                  {formatLpm(s.deltaQLpm)} ΔQ
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="grid gap-2 border-t border-border p-2 md:grid-cols-3">
        {sectors.map((s) => {
          const leaking = s.deltaQLpm > leakThreshold || s.closeCause === 1;
          const selected = s.id === selectedSectorId;
          const selectable = s.id === localSectorId;
          const inner = (
            <div
              className={[
                'rounded-card border border-border bg-bg p-2.5',
                selected ? 'ring-2 ring-accent' : '',
                !selectable ? 'opacity-80' : '',
                leaking ? 'border-alert' : '',
              ]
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
              <p className="mt-1.5 font-mono text-xs text-text-2">Upstream</p>
              <p className="font-mono text-base">{formatLpm(s.upstreamFlowLpm)} L/min</p>
              <p className="mt-1 font-mono text-xs text-text-2">Downstream</p>
              <p className="font-mono text-base">{formatLpm(s.downstreamFlowLpm)} L/min</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <Chip accent={s.isValveClosed}>
                  Valve {s.isValveClosed ? 'CLOSED' : 'OPEN'}
                </Chip>
              </div>
            </div>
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
    </Card>
  );
}
