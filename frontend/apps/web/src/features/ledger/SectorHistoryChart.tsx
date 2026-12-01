import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { Button, Card } from '@/components/ui';
import type { AlertMarker, HistoryPoint } from './chainQueryCharts';

/** External focus from Events list hover */
export interface ChartFocusEvent {
  ts: number; // ms
  label: string;
  reason: string;
  blockNumber: number | null;
}

interface SectorHistoryChartProps {
  title: string;
  points: HistoryPoint[];
  alerts?: AlertMarker[];
  focusEvent?: ChartFocusEvent | null;
}

const SERIES = [
  { key: 'upstream' as const, label: 'Upstream', color: '#FFC400', idx: 1 },
  { key: 'downstream' as const, label: 'Downstream', color: '#FFFFFF', idx: 2 },
  { key: 'deltaQ' as const, label: 'Loss (ΔQ)', color: '#FB923C', idx: 3 },
];

type SeriesKey = (typeof SERIES)[number]['key'];

const ALERT_HIT_PX = 10;
const WHEEL_ZOOM_IN = 0.96;
const PINCH_SOFTNESS = 0.22;

interface Extents {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

function alertLabel(reason: string): string {
  if (reason === 'ANOMALY_DETECTED') return 'Leak alert';
  if (reason === 'QUOTA_EXCEEDED') return 'Quota alert';
  return 'On-chain alert';
}

interface HoverTip {
  label: string;
  time: string;
  left: number;
  top: number;
}

function clampRange(
  min: number,
  max: number,
  fullMin: number,
  fullMax: number,
): { min: number; max: number } {
  const fullSpan = fullMax - fullMin;
  const span = Math.min(Math.max(max - min, fullSpan * 0.002), fullSpan);
  let lo = min;
  let hi = min + span;
  if (lo < fullMin) {
    lo = fullMin;
    hi = fullMin + span;
  }
  if (hi > fullMax) {
    hi = fullMax;
    lo = fullMax - span;
  }
  return { min: lo, max: hi };
}

function isNearFull(nx: { min: number; max: number }, ny: { min: number; max: number }, full: Extents) {
  return (
    nx.min <= full.xMin + 1e-6 &&
    nx.max >= full.xMax - 1e-6 &&
    ny.min <= full.yMin + 1e-6 &&
    ny.max >= full.yMax - 1e-6
  );
}

function zoomAt(u: uPlot, left: number, top: number, factor: number, full: Extents): boolean {
  const xMin = u.scales.x?.min;
  const xMax = u.scales.x?.max;
  const yMin = u.scales.y?.min;
  const yMax = u.scales.y?.max;
  if (xMin == null || xMax == null || yMin == null || yMax == null) return false;
  const xVal = u.posToVal(left, 'x');
  const yVal = u.posToVal(top, 'y');
  const nx = clampRange(
    xVal - (xVal - xMin) * factor,
    xVal + (xMax - xVal) * factor,
    full.xMin,
    full.xMax,
  );
  const ny = clampRange(
    yVal - (yVal - yMin) * factor,
    yVal + (yMax - yVal) * factor,
    full.yMin,
    full.yMax,
  );
  u.batch(() => {
    u.setScale('x', nx);
    u.setScale('y', ny);
  });
  return !isNearFull(nx, ny, full);
}

function panBy(u: uPlot, dxPx: number, dyPx: number, full: Extents): boolean {
  const xMin = u.scales.x?.min;
  const xMax = u.scales.x?.max;
  const yMin = u.scales.y?.min;
  const yMax = u.scales.y?.max;
  if (xMin == null || xMax == null || yMin == null || yMax == null) return false;
  const dx = u.posToVal(0, 'x') - u.posToVal(dxPx, 'x');
  const dy = u.posToVal(0, 'y') - u.posToVal(dyPx, 'y');
  const nx = clampRange(xMin + dx, xMax + dx, full.xMin, full.xMax);
  const ny = clampRange(yMin + dy, yMax + dy, full.yMin, full.yMax);
  u.batch(() => {
    u.setScale('x', nx);
    u.setScale('y', ny);
  });
  return !isNearFull(nx, ny, full);
}

function touchDistance(a: Touch, b: Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function touchMidpoint(a: Touch, b: Touch): { x: number; y: number } {
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}

interface ChartCanvasProps {
  points: HistoryPoint[];
  alerts: AlertMarker[];
  visible: Record<SeriesKey, boolean>;
  height: number;
  onZoomedChange: (zoomed: boolean) => void;
  resetToken: number;
  focusEvent?: ChartFocusEvent | null;
}

function ChartCanvas({
  points,
  alerts,
  visible,
  height,
  onZoomedChange,
  resetToken,
  focusEvent = null,
}: ChartCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const elRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const extentsRef = useRef<Extents | null>(null);
  const alertsRef = useRef<AlertMarker[]>(alerts);
  const focusRef = useRef<ChartFocusEvent | null>(focusEvent);
  const focusLineRef = useRef<HTMLDivElement | null>(null);
  const panningRef = useRef(false);
  const onZoomedChangeRef = useRef(onZoomedChange);
  const [tip, setTip] = useState<HoverTip | null>(null);

  alertsRef.current = alerts;
  focusRef.current = focusEvent;
  onZoomedChangeRef.current = onZoomedChange;

  const placeFocusLine = useCallback(() => {
    const u = plotRef.current;
    const line = focusLineRef.current;
    const focus = focusRef.current;
    if (!u || !line || !u.over) return;
    if (!focus) {
      line.style.opacity = '0';
      return;
    }
    // CSS px relative to .u-over (same space as cursor / DOM overlays)
    const left = u.valToPos(focus.ts / 1000, 'x', false);
    const plotW = u.over.clientWidth;
    if (left < 0 || left > plotW) {
      line.style.opacity = '0';
      return;
    }
    const color = focus.reason === 'SECTOR_RESET' ? '#4ADE80' : '#FF3B3B';
    const wasHidden = line.style.opacity === '0' || line.style.opacity === '';

    line.style.top = '0';
    line.style.height = '100%';

    if (wasHidden) {
      line.style.transition = 'none';
      line.style.left = `${left}px`;
      line.style.backgroundColor = color;
      void line.offsetWidth;
      line.style.transition =
        'left 0.22s ease, background-color 0.22s ease, opacity 0.18s ease';
      line.style.opacity = '1';
      return;
    }
    line.style.left = `${left}px`;
    line.style.backgroundColor = color;
    line.style.opacity = '1';
  }, []);

  const applyReset = useCallback(() => {
    const u = plotRef.current;
    const e = extentsRef.current;
    if (!u || !e) return;
    u.batch(() => {
      u.setScale('x', { min: e.xMin, max: e.xMax });
      u.setScale('y', { min: e.yMin, max: e.yMax });
    });
    onZoomedChangeRef.current(false);
    setTip(null);
  }, []);

  useEffect(() => {
    applyReset();
  }, [resetToken, applyReset]);

  useEffect(() => {
    const u = plotRef.current;
    const full = extentsRef.current;
    if (!u || !full) {
      placeFocusLine();
      return;
    }
    // If focused time is outside current view, snap scale to full extents (includes alerts)
    if (focusEvent) {
      const t = focusEvent.ts / 1000;
      const xMin = u.scales.x?.min;
      const xMax = u.scales.x?.max;
      if (xMin != null && xMax != null && (t < xMin || t > xMax)) {
        u.batch(() => {
          u.setScale('x', { min: full.xMin, max: full.xMax });
          u.setScale('y', { min: full.yMin, max: full.yMax });
        });
        onZoomedChangeRef.current(false);
      }
    }
    // Double-rAF so CSS transition runs from previous left → new left
    requestAnimationFrame(() => {
      requestAnimationFrame(() => placeFocusLine());
    });
  }, [focusEvent, placeFocusLine]);

  useEffect(() => {
    if (!elRef.current) return;

    const data: uPlot.AlignedData = [
      points.map((p) => p.ts / 1000),
      points.map((p) => p.upstream),
      points.map((p) => p.downstream),
      points.map((p) => p.deltaQ),
    ];

    const xs = (data[0] ?? []).filter((n): n is number => typeof n === 'number');
    const ys = [...(data[1] ?? []), ...(data[2] ?? []), ...(data[3] ?? [])].filter(
      (n): n is number => typeof n === 'number',
    );
    const yHi = Math.max(...ys, 10) * 1.1;
    // Include alert / focus times so leak markers aren't clipped off the left/right edge
    const markerTimes = [...xs, ...alerts.map((a) => a.ts / 1000)];
    let xMin = markerTimes.length ? Math.min(...markerTimes) : 0;
    let xMaxRaw = markerTimes.length ? Math.max(...markerTimes) : 1;
    if (xMaxRaw <= xMin) xMaxRaw = xMin + 1;
    const pad = Math.max((xMaxRaw - xMin) * 0.04, 30); // ≥30s padding
    const extents: Extents = {
      xMin: xMin - pad,
      xMax: xMaxRaw + pad,
      yMin: 0,
      yMax: yHi,
    };
    extentsRef.current = extents;

    // Always recreate when this canvas mounts / data identity changes — keeps expand clean.
    plotRef.current?.destroy();
    plotRef.current = new uPlot(
      {
        width: elRef.current.clientWidth || 600,
        height,
        scales: {
          x: { time: true, min: extents.xMin, max: extents.xMax },
          y: { min: extents.yMin, max: extents.yMax },
        },
        axes: [
          { stroke: '#A0A0A0', grid: { stroke: '#2A2A2A' }, ticks: { stroke: '#2A2A2A' } },
          { stroke: '#A0A0A0', grid: { stroke: '#2A2A2A' }, ticks: { stroke: '#2A2A2A' } },
        ],
        series: [
          {},
          {
            label: 'Upstream',
            stroke: '#FFC400',
            width: 2,
            points: { show: true, size: 5, fill: '#FFC400' },
            show: visible.upstream,
          },
          {
            label: 'Downstream',
            stroke: '#FFFFFF',
            width: 2,
            points: { show: true, size: 5, fill: '#FFFFFF' },
            show: visible.downstream,
          },
          {
            label: 'Loss (ΔQ)',
            stroke: '#FB923C',
            width: 2,
            points: { show: true, size: 5, fill: '#FB923C' },
            show: visible.deltaQ,
          },
        ],
        legend: { show: true },
        cursor: { show: true, drag: { setScale: false, x: false, y: false } },
        hooks: {
          setScale: [() => placeFocusLine()],
          draw: [
            (u) => {
              const marks = alertsRef.current;
              const focus = focusRef.current;
              const ctx = u.ctx;
              const { left, top, width, height: h } = u.bbox;
              const dpr = window.devicePixelRatio || 1;
              ctx.save();
              ctx.beginPath();
              ctx.rect(left, top, width, h);
              ctx.clip();

              // Baseline alert markers (dim when a focus line is active)
              ctx.strokeStyle = '#FF3B3B';
              ctx.lineWidth = Math.max(1.5, 1.5 * dpr);
              ctx.setLineDash([5 * dpr, 4 * dpr]);
              ctx.globalAlpha = focus ? 0.25 : 0.55;
              for (const mark of marks) {
                if (focus && Math.abs(mark.ts - focus.ts) < 500) continue;
                const x = u.valToPos(mark.ts / 1000, 'x', true);
                if (x < left || x > left + width) continue;
                ctx.beginPath();
                ctx.moveTo(x, top);
                ctx.lineTo(x, top + h);
                ctx.stroke();
              }
              ctx.restore();
              placeFocusLine();
            },
          ],
        },
      },
      data,
      elRef.current,
    );
    onZoomedChangeRef.current(false);

    const plot = plotRef.current;
    const over = plot.over;
    over.style.cursor = 'grab';

    // Focus line lives inside .u-over so valToPos CSS px map 1:1 (over is already position:absolute)
    const focusLine = document.createElement('div');
    focusLine.setAttribute('aria-hidden', 'true');
    focusLine.style.cssText = [
      'position:absolute',
      'top:0',
      'height:100%',
      'width:3px',
      'margin-left:-1.5px',
      'pointer-events:none',
      'z-index:6',
      'opacity:0',
      'border-radius:1px',
      'box-shadow:0 0 0 1px rgba(255,255,255,0.9)',
      'transition:left 0.22s ease, background-color 0.22s ease, opacity 0.18s ease',
    ].join(';');
    over.appendChild(focusLine);
    focusLineRef.current = focusLine;
    placeFocusLine();

    const onWheel = (e: WheelEvent) => {
      const full = extentsRef.current;
      if (!full) return;
      e.preventDefault();
      const rect = over.getBoundingClientRect();
      const factor = e.deltaY < 0 ? WHEEL_ZOOM_IN : 1 / WHEEL_ZOOM_IN;
      onZoomedChangeRef.current(zoomAt(plot, e.clientX - rect.left, e.clientY - rect.top, factor, full));
      setTip(null);
    };

    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      panningRef.current = true;
      lastX = e.clientX;
      lastY = e.clientY;
      over.style.cursor = 'grabbing';
      over.setPointerCapture(e.pointerId);
      setTip(null);
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!panningRef.current) return;
      const full = extentsRef.current;
      if (!full) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (dx === 0 && dy === 0) return;
      onZoomedChangeRef.current(panBy(plot, dx, dy, full));
    };

    const endPan = (e: PointerEvent) => {
      if (!panningRef.current) return;
      panningRef.current = false;
      over.style.cursor = 'grab';
      try {
        over.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    };

    let pinchStartDist = 0;
    let singleTouch: { id: number; x: number; y: number } | null = null;

    const onTouchStart = (e: TouchEvent) => {
      const a = e.touches.item(0);
      const b = e.touches.item(1);
      if (e.touches.length === 2 && a && b) {
        singleTouch = null;
        pinchStartDist = touchDistance(a, b);
        setTip(null);
        return;
      }
      if (e.touches.length === 1 && a) {
        singleTouch = { id: a.identifier, x: a.clientX, y: a.clientY };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const full = extentsRef.current;
      if (!full) return;
      const a = e.touches.item(0);
      const b = e.touches.item(1);
      if (e.touches.length === 2 && a && b && pinchStartDist > 0) {
        e.preventDefault();
        const dist = touchDistance(a, b);
        const raw = pinchStartDist / dist;
        pinchStartDist = dist;
        const softened = 1 + (raw - 1) * PINCH_SOFTNESS;
        const mid = touchMidpoint(a, b);
        const rect = over.getBoundingClientRect();
        onZoomedChangeRef.current(
          zoomAt(plot, mid.x - rect.left, mid.y - rect.top, softened, full),
        );
        return;
      }
      if (e.touches.length === 1 && a && singleTouch && a.identifier === singleTouch.id) {
        e.preventDefault();
        const dx = a.clientX - singleTouch.x;
        const dy = a.clientY - singleTouch.y;
        singleTouch = { id: a.identifier, x: a.clientX, y: a.clientY };
        onZoomedChangeRef.current(panBy(plot, dx, dy, full));
      }
    };

    const onTouchEnd = () => {
      pinchStartDist = 0;
      singleTouch = null;
    };

    const onHoverMove = (e: MouseEvent) => {
      if (panningRef.current) {
        setTip(null);
        return;
      }
      const marks = alertsRef.current;
      if (marks.length === 0 || !wrapRef.current) {
        setTip(null);
        return;
      }
      const overRect = over.getBoundingClientRect();
      const localX = e.clientX - overRect.left;
      let best: AlertMarker | null = null;
      let bestDist = ALERT_HIT_PX;
      for (const mark of marks) {
        const ax = plot.valToPos(mark.ts / 1000, 'x', false);
        const dist = Math.abs(ax - localX);
        if (dist < bestDist) {
          bestDist = dist;
          best = mark;
        }
      }
      if (!best) {
        setTip(null);
        if (!panningRef.current) over.style.cursor = 'grab';
        return;
      }
      over.style.cursor = 'pointer';
      const wrapRect = wrapRef.current.getBoundingClientRect();
      setTip({
        label: alertLabel(best.reason),
        time: new Date(best.ts).toLocaleString(),
        left: e.clientX - wrapRect.left + 12,
        top: e.clientY - wrapRect.top + 12,
      });
    };

    const onHoverLeave = () => {
      setTip(null);
      if (!panningRef.current) over.style.cursor = 'grab';
    };

    over.addEventListener('dblclick', applyReset);
    over.addEventListener('wheel', onWheel, { passive: false });
    over.addEventListener('pointerdown', onPointerDown);
    over.addEventListener('pointermove', onPointerMove);
    over.addEventListener('pointerup', endPan);
    over.addEventListener('pointercancel', endPan);
    over.addEventListener('touchstart', onTouchStart, { passive: true });
    over.addEventListener('touchmove', onTouchMove, { passive: false });
    over.addEventListener('touchend', onTouchEnd);
    over.addEventListener('touchcancel', onTouchEnd);
    over.addEventListener('mousemove', onHoverMove);
    over.addEventListener('mouseleave', onHoverLeave);

    const onResize = () => {
      if (plotRef.current && elRef.current) {
        plotRef.current.setSize({ width: elRef.current.clientWidth, height });
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      over.removeEventListener('dblclick', applyReset);
      over.removeEventListener('wheel', onWheel);
      over.removeEventListener('pointerdown', onPointerDown);
      over.removeEventListener('pointermove', onPointerMove);
      over.removeEventListener('pointerup', endPan);
      over.removeEventListener('pointercancel', endPan);
      over.removeEventListener('touchstart', onTouchStart);
      over.removeEventListener('touchmove', onTouchMove);
      over.removeEventListener('touchend', onTouchEnd);
      over.removeEventListener('touchcancel', onTouchEnd);
      over.removeEventListener('mousemove', onHoverMove);
      over.removeEventListener('mouseleave', onHoverLeave);
      focusLine.remove();
      focusLineRef.current = null;
      plotRef.current?.destroy();
      plotRef.current = null;
    };
    // visible applied via setSeries below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, alerts, height, applyReset, placeFocusLine]);

  useEffect(() => {
    const u = plotRef.current;
    if (!u) return;
    for (const s of SERIES) {
      u.setSeries(s.idx, { show: visible[s.key] });
    }
  }, [visible]);

  return (
    <div ref={wrapRef} className="relative w-full overflow-hidden">
      <div ref={elRef} className="w-full" />
      {tip && !focusEvent ? (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-20 max-w-[220px] rounded-btn border border-[#FF3B3B]/50 bg-bg px-2 py-1.5 shadow-lg"
          style={{ left: tip.left, top: tip.top }}
        >
          <p className="text-xs font-medium text-[#FF3B3B]">{tip.label}</p>
          <p className="mt-0.5 font-mono text-[10px] text-text-2">{tip.time}</p>
        </div>
      ) : null}
    </div>
  );
}

function SeriesToggles({
  visible,
  onToggle,
}: {
  visible: Record<SeriesKey, boolean>;
  onToggle: (key: SeriesKey) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {SERIES.map((s) => {
        const on = visible[s.key];
        return (
          <button
            key={s.key}
            type="button"
            aria-pressed={on}
            className={`rounded-btn border px-2 py-1 font-mono text-[11px] transition-colors ${
              on
                ? 'border-border bg-bg text-text'
                : 'border-border/50 bg-transparent text-text-2 opacity-50'
            }`}
            onClick={() => onToggle(s.key)}
          >
            <span
              className="mr-1.5 inline-block h-2 w-2 rounded-full"
              style={{ background: on ? s.color : 'transparent', outline: `1px solid ${s.color}` }}
              aria-hidden
            />
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

export function SectorHistoryChart({
  title,
  points,
  alerts = [],
  focusEvent = null,
}: SectorHistoryChartProps) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({
    upstream: true,
    downstream: true,
    deltaQ: true,
  });
  const [expandHeight, setExpandHeight] = useState(560);

  const toggle = (key: SeriesKey) => {
    setVisible((v) => {
      const next = { ...v, [key]: !v[key] };
      if (!next.upstream && !next.downstream && !next.deltaQ) return v;
      return next;
    });
  };

  const closeExpand = useCallback(() => setExpanded(false), []);

  useEffect(() => {
    if (!expanded) return;
    const measure = () => setExpandHeight(Math.max(360, window.innerHeight - 160));
    measure();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeExpand();
    };
    window.addEventListener('resize', measure);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('resize', measure);
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded, closeExpand]);

  const actions = points.length > 0 ? (
    <div className="flex flex-wrap items-center gap-2">
      {zoomed ? (
        <Button variant="ghost" size="sm" onClick={() => setResetToken((n) => n + 1)}>
          Reset zoom
        </Button>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        onClick={() => setExpanded(true)}
        aria-haspopup="dialog"
      >
        Expand
      </Button>
    </div>
  ) : null;

  return (
    <>
      <Card>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="label-caps text-text">{title}</h2>
          {actions}
        </div>
        {points.length === 0 ? (
          <div className="h-[120px]" aria-hidden />
        ) : expanded ? (
          <p className="py-10 text-center text-sm text-text-2">Graph open full screen</p>
        ) : (
          <>
            <div className="mb-2">
              <SeriesToggles visible={visible} onToggle={toggle} />
            </div>
            <ChartCanvas
              points={points}
              alerts={alerts}
              visible={visible}
              height={340}
              onZoomedChange={setZoomed}
              resetToken={resetToken}
              focusEvent={focusEvent}
            />
          </>
        )}
      </Card>

      {expanded && points.length > 0
        ? createPortal(
            <div className="fixed inset-0 z-[100] flex flex-col bg-bg">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                <h2 id={titleId} className="label-caps text-text">
                  {title}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {zoomed ? (
                    <Button variant="ghost" size="sm" onClick={() => setResetToken((n) => n + 1)}>
                      Reset zoom
                    </Button>
                  ) : null}
                  <Button variant="outline" size="sm" onClick={closeExpand} aria-label="Close expanded graph">
                    Close
                  </Button>
                </div>
              </div>
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4"
              >
                <SeriesToggles visible={visible} onToggle={toggle} />
                <ChartCanvas
                  points={points}
                  alerts={alerts}
                  visible={visible}
                  height={expandHeight}
                  onZoomedChange={setZoomed}
                  resetToken={resetToken}
                  focusEvent={focusEvent}
                />
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
