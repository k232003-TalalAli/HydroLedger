import { useEffect, useId, useMemo, useRef, useState } from 'react';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

/** Local calendar → YYYY-MM-DD */
export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

function formatDisplay(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function monthLabel(y: number, m: number): string {
  return new Date(y, m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/** Monday-first grid of Date | null for empty cells */
function monthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const startPad = (first.getDay() + 6) % 7; // Mon=0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startPad; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

interface DateFieldProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (iso: string) => void;
  placeholder?: string;
  id?: string;
}

export function DateField({ value, onChange, placeholder = 'Pick a day', id }: DateFieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const selected = useMemo(() => parseIsoDate(value), [value]);
  const today = useMemo(() => {
    const t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), t.getDate());
  }, []);

  const [viewY, setViewY] = useState(() => (selected ?? today).getFullYear());
  const [viewM, setViewM] = useState(() => (selected ?? today).getMonth());

  useEffect(() => {
    if (!open) return;
    if (selected) {
      setViewY(selected.getFullYear());
      setViewM(selected.getMonth());
    }
  }, [open, selected]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const cells = useMemo(() => monthGrid(viewY, viewM), [viewY, viewM]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewY, viewM + delta, 1);
    setViewY(d.getFullYear());
    setViewM(d.getMonth());
  };

  const pick = (d: Date) => {
    onChange(toIsoDate(d));
    setOpen(false);
  };

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  return (
    <div ref={rootRef} className="relative">
      <button
        id={fieldId}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-btn border border-border bg-bg px-2 font-mono text-sm text-text hover:border-accent/60"
        onClick={() => setOpen((o) => !o)}
      >
        <span className={value ? 'text-text' : 'text-text-2'}>
          {value ? formatDisplay(value) : placeholder}
        </span>
        <span className="text-text-2" aria-hidden>
          ▾
        </span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose date"
          className="absolute left-0 top-[calc(100%+4px)] z-40 w-[280px] rounded-card border border-border bg-surface p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              className="rounded-btn border border-border px-2 py-1 text-xs text-text-2 hover:border-accent/60 hover:text-text"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              ‹
            </button>
            <p className="font-sans text-xs font-medium text-text">{monthLabel(viewY, viewM)}</p>
            <button
              type="button"
              className="rounded-btn border border-border px-2 py-1 text-xs text-text-2 hover:border-accent/60 hover:text-text"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              ›
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-0.5">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1 text-center font-mono text-[10px] text-text-2">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              if (!d) {
                return <div key={`e-${i}`} className="h-8" />;
              }
              const isSelected = selected ? sameDay(d, selected) : false;
              const isToday = sameDay(d, today);
              return (
                <button
                  key={toIsoDate(d)}
                  type="button"
                  className={[
                    'h-8 rounded-btn font-mono text-xs transition-colors',
                    isSelected
                      ? 'bg-accent text-accent-ink'
                      : isToday
                        ? 'border border-accent/50 text-accent hover:bg-accent/10'
                        : 'text-text hover:bg-accent/10',
                  ].join(' ')}
                  onClick={() => pick(d)}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex justify-between gap-2 border-t border-border pt-2">
            <button
              type="button"
              className="text-xs text-text-2 hover:text-accent"
              onClick={() => pick(today)}
            >
              Today
            </button>
            {value ? (
              <button
                type="button"
                className="text-xs text-text-2 hover:text-accent"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                Clear
              </button>
            ) : (
              <span />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
