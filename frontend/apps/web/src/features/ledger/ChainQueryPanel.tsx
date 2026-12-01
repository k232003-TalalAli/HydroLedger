import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, Card, Chip } from '@/components/ui';
import { fetchChainQuery, type ChainQueryMode, type ChainQueryParams } from '@/lib/chainQuery';
import {
  alertReasonLabel,
  dayEndLabel,
  dayStartLabel,
  extractOneSectorHistory,
  extractSectorHistory,
  extractStoryEvents,
  formatQueryDay,
  parseAlertList,
  summarizeWindow,
  type AlertListItem,
} from './chainQueryCharts';
import { DateField } from './DateField';
import { SectorHistoryChart, type ChartFocusEvent } from './SectorHistoryChart';

const MODES: { id: ChainQueryMode; label: string }[] = [
  { id: 'date', label: 'Date' },
  { id: 'range', label: 'Range' },
  { id: 'alertResolution', label: 'Alert resolution' },
];

const chartModes = new Set<ChainQueryMode>(['date', 'range']);

function formatMonthWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChainQueryPanel() {
  const [mode, setMode] = useState<ChainQueryMode>('date');
  const [date, setDate] = useState('');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  const [alertList, setAlertList] = useState<AlertListItem[] | null>(null);
  const [listBusy, setListBusy] = useState(false);
  const [storyBusyId, setStoryBusyId] = useState<string | null>(null);
  const [storyResult, setStoryResult] = useState<unknown>(null);
  const [storySectorId, setStorySectorId] = useState<string | null>(null);
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [focusEvent, setFocusEvent] = useState<ChartFocusEvent | null>(null);
  const storyPanelRef = useRef<HTMLDivElement>(null);

  const showCharts = chartModes.has(mode);
  const isAlertResolution = mode === 'alertResolution';

  const params: ChainQueryParams | null = useMemo(() => {
    if (mode === 'date') {
      if (!date.trim()) return null;
      return { date: formatQueryDay(date) };
    }
    if (mode === 'range') {
      if (!rangeFrom.trim() || !rangeTo.trim()) return null;
      if (rangeFrom > rangeTo) return null;
      return {
        from: dayStartLabel(rangeFrom),
        to: dayEndLabel(rangeTo),
      };
    }
    return { type: 'alert', verbose: true };
  }, [mode, date, rangeFrom, rangeTo]);

  const history = useMemo(
    () => (showCharts && result != null ? extractSectorHistory(result) : null),
    [showCharts, result],
  );
  const windowSummary = useMemo(
    () => (showCharts && result != null ? summarizeWindow(result) : null),
    [showCharts, result],
  );

  const storyHistory = useMemo(() => {
    if (!storyResult || !storySectorId) return null;
    return extractOneSectorHistory(storyResult, storySectorId);
  }, [storyResult, storySectorId]);

  const storyEvents = useMemo(
    () => (storyResult != null ? extractStoryEvents(storyResult) : []),
    [storyResult],
  );

  useEffect(() => {
    if (!storyResult || !selectedAlertId) return;
    storyPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [storyResult, selectedAlertId]);

  const clearStory = () => {
    setStoryResult(null);
    setStorySectorId(null);
    setSelectedAlertId(null);
    setFocusEvent(null);
  };

  const loadAlertList = async () => {
    setListBusy(true);
    setError(null);
    setAlertList(null);
    clearStory();
    try {
      const out = await fetchChainQuery({ type: 'alert', verbose: true });
      setAlertList(parseAlertList(out));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setListBusy(false);
    }
  };

  const run = async () => {
    if (mode === 'alertResolution') {
      await loadAlertList();
      return;
    }
    if (!params) {
      setError(
        mode === 'range' && rangeFrom && rangeTo && rangeFrom > rangeTo
          ? '“From” must be on or before “To”.'
          : 'Fill the required fields first.',
      );
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const out = await fetchChainQuery(params);
      setResult(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const showStory = async (item: AlertListItem) => {
    setStoryBusyId(item.id);
    setError(null);
    setSelectedAlertId(item.id);
    setStoryResult(null);
    setStorySectorId(item.sectorId);
    try {
      const out = await fetchChainQuery({
        alert: item.blockNumber,
        sector: item.sectorId,
      });
      setStoryResult(out);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSelectedAlertId(null);
      setStorySectorId(null);
    } finally {
      setStoryBusyId(null);
    }
  };

  const switchMode = (id: ChainQueryMode) => {
    setMode(id);
    setError(null);
    setResult(null);
    setAlertList(null);
    clearStory();
  };

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Query mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            className={`rounded-btn border px-2 py-1 text-xs ${
              mode === m.id
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border text-text-2 hover:border-accent/60'
            }`}
            onClick={() => switchMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {!isAlertResolution ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {mode === 'date' ? (
            <Field label="Day">
              <DateField value={date} onChange={setDate} placeholder="Pick a day" />
            </Field>
          ) : null}

          {mode === 'range' ? (
            <>
              <Field label="From">
                <DateField value={rangeFrom} onChange={setRangeFrom} placeholder="Start day" />
              </Field>
              <Field label="To">
                <DateField value={rangeTo} onChange={setRangeTo} placeholder="End day" />
              </Field>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-4">
        <Button
          onClick={() => void run()}
          disabled={isAlertResolution ? listBusy : busy || !params}
        >
          {isAlertResolution
            ? listBusy
              ? 'Loading…'
              : 'Search'
            : busy
              ? 'Searching…'
              : 'Search'}
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-accent" role="alert">
          {error}
        </p>
      ) : null}

      {isAlertResolution && alertList !== null ? (
        <div className="space-y-4">
          {alertList.length === 0 ? (
            <p className="text-sm text-text-2">No on-chain alerts found.</p>
          ) : (
            <ul className="space-y-3">
              {alertList.map((a) => {
                const selected = selectedAlertId === a.id;
                const loading = storyBusyId === a.id;
                const showInlineStory =
                  selected && storyResult != null && storyHistory != null && storySectorId === a.sectorId;
                return (
                  <li
                    key={a.id}
                    className={`rounded-card border bg-bg p-3 ${
                      selected ? 'border-accent' : 'border-border'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="font-sans text-sm font-medium text-text">
                          {alertReasonLabel(a.reason)} · {a.sectorId.replace('_', ' ')}
                        </p>
                        <p className="font-mono text-xs text-text-2">
                          Block {a.blockNumber}
                          {a.detectedAt ? ` · ${formatMonthWhen(a.detectedAt)}` : ''}
                        </p>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {a.status ? <Chip>{a.status}</Chip> : null}
                          <Chip accent>id {a.id.length > 18 ? `${a.id.slice(0, 10)}…` : a.id}</Chip>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={selected ? 'outline' : 'primary'}
                        disabled={loading || listBusy}
                        onClick={() => void showStory(a)}
                      >
                        {loading ? 'Loading…' : selected ? 'Reload story' : 'Show story'}
                      </Button>
                    </div>

                    {loading ? (
                      <p className="mt-3 text-sm text-text-2">Loading story…</p>
                    ) : null}

                    {showInlineStory ? (
                      <div
                        ref={storyPanelRef}
                        className="mt-4 space-y-4 border-t border-border pt-4"
                        role="status"
                      >
                        {storyEvents.length > 0 ? (
                          <ul className="space-y-2">
                            {storyEvents.map((ev, i) => {
                              const ts = ev.detectedAt ? Date.parse(ev.detectedAt) : NaN;
                              const canFocus = Number.isFinite(ts);
                              const focused =
                                focusEvent != null &&
                                focusEvent.ts === ts &&
                                focusEvent.reason === ev.reason;
                              return (
                                <li
                                  key={`${ev.blockNumber}-${ev.reason}-${i}`}
                                  className={`flex flex-wrap items-baseline justify-between gap-2 rounded-btn border-b border-border/60 px-1 py-2 last:border-0 ${
                                    canFocus ? 'cursor-pointer hover:bg-surface' : ''
                                  } ${focused ? 'bg-surface ring-1 ring-accent/40' : ''}`}
                                  onMouseEnter={() => {
                                    if (!canFocus) return;
                                    setFocusEvent({
                                      ts,
                                      label: ev.label,
                                      reason: ev.reason,
                                      blockNumber: ev.blockNumber,
                                    });
                                  }}
                                  onMouseLeave={() => setFocusEvent(null)}
                                >
                                  <div className="min-w-0">
                                    <p className="text-sm text-text">{ev.label}</p>
                                  </div>
                                  <p className="shrink-0 font-mono text-[10px] text-text-2">
                                    {ev.blockNumber != null ? `#${ev.blockNumber}` : ''}
                                    {ev.detectedAt ? ` · ${formatMonthWhen(ev.detectedAt)}` : ''}
                                  </p>
                                </li>
                              );
                            })}
                          </ul>
                        ) : null}
                        <SectorHistoryChart
                          title={`${a.sectorId.replace('_', ' ')} · alert story`}
                          points={storyHistory.points}
                          alerts={storyHistory.alerts}
                          focusEvent={focusEvent}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {result !== null && showCharts && history ? (
        <div className="space-y-4" role="status">
          {windowSummary && (windowSummary.from || windowSummary.to) ? (
            <p className="text-sm text-text-2">
              {windowSummary.from ? formatMonthWhen(windowSummary.from) : ''}
              {windowSummary.from && windowSummary.to ? ' TO ' : ''}
              {windowSummary.to ? formatMonthWhen(windowSummary.to) : ''}
            </p>
          ) : null}
          {history.map((s) => (
            <SectorHistoryChart
              key={s.sectorId}
              title={`${s.sectorId.replace('_', ' ')} · flow history`}
              points={s.points}
              alerts={s.alerts}
            />
          ))}
        </div>
      ) : null}
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="block space-y-1 text-sm">
      <span className="label-caps text-text-2">{label}</span>
      {children}
    </div>
  );
}
