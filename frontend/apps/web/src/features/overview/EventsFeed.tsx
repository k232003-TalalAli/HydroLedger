import { useEffect, useRef, useState } from 'react';
import type { AuditEvent } from '@hydroledger/shared';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui';
import { formatRelativeTime, truncateHash } from '@/lib/format';

interface EventsFeedProps {
  events: AuditEvent[];
  showLedgerLink?: boolean;
}

export function EventsFeed({ events, showLedgerLink = true }: EventsFeedProps) {
  const seenRef = useRef<Set<string>>(new Set());
  const primedRef = useRef(false);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    const slice = events.slice(0, 8);
    if (!primedRef.current) {
      for (const e of slice) seenRef.current.add(e.id);
      primedRef.current = true;
      return;
    }
    const nextFresh = new Set<string>();
    for (const e of slice) {
      if (!seenRef.current.has(e.id)) {
        nextFresh.add(e.id);
        seenRef.current.add(e.id);
      }
    }
    if (nextFresh.size === 0) return;
    setFreshIds(nextFresh);
    const t = window.setTimeout(() => setFreshIds(new Set()), 900);
    return () => window.clearTimeout(t);
  }, [events]);

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="label-caps text-text">Recent events</h2>
        {showLedgerLink ? (
          <Link to="/ledger" className="text-xs text-accent underline">
            View ledger
          </Link>
        ) : null}
      </div>
      {events.length === 0 ? (
        <p className="text-sm text-text-2">No events yet.</p>
      ) : (
        <ul className="space-y-2">
          {events.slice(0, 8).map((e) => (
            <li
              key={e.id}
              className={[
                'flex items-center justify-between gap-2 border-b border-border pb-2 last:border-0',
                freshIds.has(e.id) ? 'event-row-in' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <div>
                <p className="font-mono text-xs text-text">{e.name}</p>
                <p className="text-xs text-text-2">{e.payload}</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-xs text-text-2">{formatRelativeTime(e.ts)}</p>
                {e.txHash ? (
                  <p className="font-mono text-xs text-accent">{truncateHash(e.txHash)}</p>
                ) : (
                  <p className="font-mono text-xs text-text-2">MQTT</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
