import { useMemo, useState, type ReactNode } from 'react';
import { SECTOR_IDS } from '@hydroledger/shared';
import { Button, Card } from '@/components/ui';
import {
  CHAIN_QUERY_TYPES,
  fetchChainQuery,
  type ChainQueryMode,
  type ChainQueryParams,
} from '@/lib/chainQuery';
import { localSectorId } from '@/lib/localSector';

const MODES: { id: ChainQueryMode; label: string }[] = [
  { id: 'block', label: 'Block' },
  { id: 'date', label: 'Date' },
  { id: 'alert', label: 'Alert' },
  { id: 'range', label: 'Range' },
  { id: 'alertTime', label: 'Alert time' },
  { id: 'type', label: 'Type' },
];

function sectorOptions(includeAll: boolean) {
  const opts = SECTOR_IDS.map((id) => ({ value: id, label: id.replace('_', ' ') }));
  if (includeAll) return [{ value: '', label: 'All sectors' }, ...opts];
  return opts;
}

export function ChainQueryPanel() {
  const defaultSector = localSectorId();
  const [mode, setMode] = useState<ChainQueryMode>('block');
  const [block, setBlock] = useState('');
  const [date, setDate] = useState('');
  const [alertBlock, setAlertBlock] = useState('');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [type, setType] = useState<(typeof CHAIN_QUERY_TYPES)[number]>('alert');
  const [sector, setSector] = useState<string>(defaultSector);
  const [verbose, setVerbose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<unknown>(null);

  const allowAllSectors = mode === 'date' || mode === 'range' || mode === 'type';

  const params: ChainQueryParams | null = useMemo(() => {
    if (mode === 'block') {
      if (!block.trim()) return null;
      return { block: block.trim() };
    }
    if (mode === 'date') {
      if (!date.trim()) return null;
      return { date: date.trim(), sector: sector || undefined };
    }
    if (mode === 'alert') {
      if (!alertBlock.trim()) return null;
      return { alert: alertBlock.trim(), sector: sector || undefined };
    }
    if (mode === 'range') {
      if (!rangeFrom.trim() || !rangeTo.trim()) return null;
      return {
        from: rangeFrom.trim(),
        to: rangeTo.trim(),
        sector: sector || undefined,
      };
    }
    if (mode === 'alertTime') {
      if (!alertBlock.trim()) return null;
      return { alert: alertBlock.trim(), time: true, sector: sector || undefined };
    }
    return {
      type,
      sector: sector || undefined,
      verbose,
    };
  }, [mode, block, date, alertBlock, rangeFrom, rangeTo, type, sector, verbose]);

  const run = async () => {
    if (!params) {
      setError('Fill the required fields first.');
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

  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <h2 className="label-caps text-text">Chain query</h2>
      </div>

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
            onClick={() => {
              setMode(m.id);
              setError(null);
            }}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {mode === 'block' ? (
          <Field label="Block number">
            <input
              className={inputClass}
              inputMode="numeric"
              placeholder="e.g. 270"
              value={block}
              onChange={(e) => setBlock(e.target.value)}
            />
          </Field>
        ) : null}

        {mode === 'date' ? (
          <Field label="Day">
            <input
              className={inputClass}
              placeholder="e.g. 27 Nov 2026"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        ) : null}

        {mode === 'alert' || mode === 'alertTime' ? (
          <Field label="Alert block number">
            <input
              className={inputClass}
              inputMode="numeric"
              placeholder="e.g. 159"
              value={alertBlock}
              onChange={(e) => setAlertBlock(e.target.value)}
            />
          </Field>
        ) : null}

        {mode === 'range' ? (
          <>
            <Field label="From">
              <input
                className={inputClass}
                placeholder="23 Nov 2026 22:16:52"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
              />
            </Field>
            <Field label="To">
              <input
                className={inputClass}
                placeholder="24 Nov 2026 20:41:31"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
              />
            </Field>
          </>
        ) : null}

        {mode === 'type' ? (
          <Field label="Type">
            <select
              className={inputClass}
              value={type}
              onChange={(e) => setType(e.target.value as (typeof CHAIN_QUERY_TYPES)[number])}
            >
              {CHAIN_QUERY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        ) : null}

        {mode !== 'block' ? (
          <Field label="Sector">
            <select
              className={inputClass}
              value={sector}
              onChange={(e) => setSector(e.target.value)}
            >
              {sectorOptions(allowAllSectors).map((o) => (
                <option key={o.value || 'all'} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        {mode === 'type' && (
          <label className="flex items-center gap-2 text-xs text-text-2">
            <input
              type="checkbox"
              checked={verbose}
              onChange={(e) => setVerbose(e.target.checked)}
            />
            Verbose
          </label>
        )}
        <Button onClick={() => void run()} disabled={busy || !params}>
          {busy ? 'Querying…' : 'Run query'}
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-accent" role="alert">
          {error}
        </p>
      ) : null}

      {result !== null ? <PrettyJson data={result} /> : null}
    </Card>
  );
}

const inputClass =
  'h-8 w-full rounded-btn border border-border bg-bg px-2 font-mono text-sm text-text';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="label-caps text-text-2">{label}</span>
      {children}
    </label>
  );
}

function labelKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

const ISO_DATE_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/;

function formatPrimitive(value: string | number | boolean | null): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return String(value);
  if (ISO_DATE_RE.test(value)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
  }
  return value;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function PrettyJson({ data }: { data: unknown }) {
  return (
    <div
      className="max-h-[36rem] overflow-auto rounded-card border border-border bg-surface p-3"
      role="status"
    >
      <JsonNode value={data} depth={0} />
    </div>
  );
}

function JsonNode({
  value,
  depth,
  label,
}: {
  value: unknown;
  depth: number;
  label?: string;
}) {
  if (value === undefined) {
    return (
      <Row label={label} depth={depth}>
        <span className="font-mono text-text-2">undefined</span>
      </Row>
    );
  }

  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const isLongHash = typeof value === 'string' && /^0x[a-fA-F0-9]{40,}$/.test(value);
    return (
      <Row label={label} depth={depth}>
        <span
          className={`break-all font-mono text-sm text-text ${isLongHash ? 'text-text-2' : ''}`}
        >
          {formatPrimitive(value)}
        </span>
      </Row>
    );
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return (
        <Row label={label} depth={depth}>
          <span className="font-mono text-text-2">[]</span>
        </Row>
      );
    }

    const allPrimitive = value.every(
      (item) =>
        item === null ||
        typeof item === 'string' ||
        typeof item === 'number' ||
        typeof item === 'boolean',
    );

    if (allPrimitive) {
      return (
        <div className={depth > 0 ? 'mt-1' : ''}>
          {label ? <SectionLabel label={label} depth={depth} count={value.length} /> : null}
          <div className="mt-1 flex flex-wrap gap-1.5" style={{ paddingLeft: depth * 12 }}>
            {value.map((item, i) => (
              <span
                key={i}
                className="rounded-btn border border-border bg-bg px-2 py-0.5 font-mono text-xs text-text"
              >
                {formatPrimitive(item as string | number | boolean | null)}
              </span>
            ))}
          </div>
        </div>
      );
    }

    return (
      <div className={depth > 0 ? 'mt-2' : 'space-y-2'}>
        {label ? <SectionLabel label={label} depth={depth} count={value.length} /> : null}
        <ul className="space-y-2" style={{ paddingLeft: label ? 0 : undefined }}>
          {value.map((item, i) => (
            <li
              key={i}
              className="rounded-card border border-border bg-bg p-3"
              style={{ marginLeft: depth * 4 }}
            >
              <p className="mb-2 label-caps text-text-2">[{i}]</p>
              <JsonNode value={item} depth={0} />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return (
        <Row label={label} depth={depth}>
          <span className="font-mono text-text-2">{'{}'}</span>
        </Row>
      );
    }

    const primitives: [string, unknown][] = [];
    const nested: [string, unknown][] = [];
    for (const [k, v] of entries) {
      if (v !== null && typeof v === 'object') nested.push([k, v]);
      else primitives.push([k, v]);
    }

    return (
      <div className={depth > 0 && label ? 'mt-2' : undefined}>
        {label ? <SectionLabel label={label} depth={depth} /> : null}
        <div
          className={label ? 'mt-1 rounded-card border border-border bg-bg p-3' : 'space-y-0'}
          style={label ? { marginLeft: Math.min(depth, 3) * 4 } : undefined}
        >
          {primitives.length > 0 ? (
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(8rem,12rem)_1fr]">
              {primitives.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-xs text-text-2">{labelKey(k)}</dt>
                  <dd className="break-all font-mono text-sm text-text">
                    {formatPrimitive(v as string | number | boolean | null)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {nested.length > 0 ? (
            <div className={primitives.length > 0 ? 'mt-3 space-y-2' : 'space-y-2'}>
              {nested.map(([k, v]) => (
                <JsonNode key={k} value={v} depth={depth + 1} label={labelKey(k)} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <Row label={label} depth={depth}>
      <span className="font-mono text-sm text-text">{String(value)}</span>
    </Row>
  );
}

function SectionLabel({
  label,
  depth,
  count,
}: {
  label: string;
  depth: number;
  count?: number;
}) {
  return (
    <p
      className="label-caps text-text-2"
      style={{ paddingLeft: Math.min(depth, 4) * 8 }}
    >
      {label}
      {count != null ? ` (${count})` : ''}
    </p>
  );
}

function Row({
  label,
  depth,
  children,
}: {
  label?: string;
  depth: number;
  children: ReactNode;
}) {
  if (!label) {
    return <div style={{ paddingLeft: depth * 12 }}>{children}</div>;
  }
  return (
    <div
      className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(8rem,12rem)_1fr]"
      style={{ paddingLeft: Math.min(depth, 4) * 8 }}
    >
      <span className="text-xs text-text-2">{label}</span>
      <div>{children}</div>
    </div>
  );
}
