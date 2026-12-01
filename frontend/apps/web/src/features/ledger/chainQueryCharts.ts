import { SECTOR_IDS, type SectorId } from '@hydroledger/shared';

export interface HistoryPoint {
  ts: number; // ms
  upstream: number;
  downstream: number;
  deltaQ: number;
}

export interface AlertMarker {
  ts: number;
  reason: string;
}

export interface SectorHistorySeries {
  sectorId: SectorId;
  points: HistoryPoint[];
  alerts: AlertMarker[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function collectEvents(result: unknown): Record<string, unknown>[] {
  if (!isRecord(result)) return [];
  const blocks = result.blocks;
  if (!Array.isArray(blocks)) return [];
  return blocks.filter(isRecord);
}

/** Build per-sector flow series + alert markers from a date/range chain-query result. */
export function extractSectorHistory(result: unknown): SectorHistorySeries[] {
  const events = collectEvents(result);
  const bySector = new Map<SectorId, { points: HistoryPoint[]; alerts: AlertMarker[] }>();
  for (const id of SECTOR_IDS) {
    bySector.set(id, { points: [], alerts: [] });
  }

  for (const ev of events) {
    const sectorId = ev.sectorId;
    if (typeof sectorId !== 'string' || !bySector.has(sectorId as SectorId)) continue;
    const bucket = bySector.get(sectorId as SectorId)!;
    const detectedAt = typeof ev.detectedAt === 'string' ? Date.parse(ev.detectedAt) : NaN;
    if (!Number.isFinite(detectedAt)) continue;

    const reason = typeof ev.reason === 'string' ? ev.reason : '';
    if (reason === 'ANOMALY_DETECTED' || reason === 'QUOTA_EXCEEDED') {
      bucket.alerts.push({ ts: detectedAt, reason });
    }

    // Flow charts use point samples (readings + breach details), not window averages.
    if (reason === 'SNAPSHOT_RECORDED') continue;

    const details = isRecord(ev.details) ? ev.details : null;
    if (!details) continue;
    const upstream = asNumber(details.upstreamLpm);
    const downstream = asNumber(details.downstreamLpm);
    const deltaQ = asNumber(details.deltaQLpm);
    if (upstream == null || downstream == null) continue;
    bucket.points.push({
      ts: detectedAt,
      upstream,
      downstream,
      deltaQ: deltaQ ?? Math.max(0, upstream - downstream),
    });
  }

  return SECTOR_IDS.map((sectorId) => {
    const bucket = bySector.get(sectorId)!;
    bucket.points.sort((a, b) => a.ts - b.ts);
    bucket.alerts.sort((a, b) => a.ts - b.ts);
    return { sectorId, points: bucket.points, alerts: bucket.alerts };
  });
}

export function formatQueryDay(isoDate: string): string {
  // input type="date" → YYYY-MM-DD → "27 Nov 2026" for chain-query parser (local calendar day)
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Start of local calendar day → string for from= */
export function dayStartLabel(isoDate: string): string {
  return `${formatQueryDay(isoDate)} 00:00:00`;
}

/** End of local calendar day → for to= */
export function dayEndLabel(isoDate: string): string {
  return `${formatQueryDay(isoDate)} 23:59:59`;
}

export function summarizeWindow(result: unknown): {
  from: string | null;
  to: string | null;
  count: number;
} {
  if (!isRecord(result)) return { from: null, to: null, count: 0 };
  const from = typeof result.from === 'string' ? result.from : null;
  const to = typeof result.to === 'string' ? result.to : null;
  const count =
    typeof result.count === 'number'
      ? result.count
      : Array.isArray(result.blocks)
        ? result.blocks.length
        : 0;
  return { from, to, count };
}

/** One alert from `type=alert&verbose=1` (or any published alert record). */
export interface AlertListItem {
  id: string;
  sectorId: string;
  reason: string;
  detectedAt: string | null;
  blockNumber: number;
  status: string | null;
  txHash: string | null;
}

export function parseAlertList(result: unknown): AlertListItem[] {
  if (!isRecord(result)) return [];
  const blocks = Array.isArray(result.blocks) ? result.blocks : [];
  const out: AlertListItem[] = [];
  for (const raw of blocks) {
    if (!isRecord(raw)) continue;
    const reason = typeof raw.reason === 'string' ? raw.reason : '';
    if (reason !== 'ANOMALY_DETECTED' && reason !== 'QUOTA_EXCEEDED') continue;
    const blockNumber = asNumber(raw.blockNumber);
    if (blockNumber == null) continue;
    const sectorId = typeof raw.sectorId === 'string' ? raw.sectorId : '';
    if (!sectorId) continue;
    out.push({
      id: typeof raw.id === 'string' ? raw.id : `${raw.txHash ?? 'alert'}-${blockNumber}`,
      sectorId,
      reason,
      detectedAt: typeof raw.detectedAt === 'string' ? raw.detectedAt : null,
      blockNumber,
      status: typeof raw.status === 'string' ? raw.status : null,
      txHash: typeof raw.txHash === 'string' ? raw.txHash : null,
    });
  }
  out.sort((a, b) => {
    const ta = a.detectedAt ? Date.parse(a.detectedAt) : 0;
    const tb = b.detectedAt ? Date.parse(b.detectedAt) : 0;
    return tb - ta;
  });
  return out;
}

export function alertReasonLabel(reason: string): string {
  if (reason === 'ANOMALY_DETECTED') return 'Leak';
  if (reason === 'QUOTA_EXCEEDED') return 'Quota';
  return reason;
}

/** Flow history for a single sector from an alert-story (or window) result. */
export function extractOneSectorHistory(
  result: unknown,
  sectorId: string,
): SectorHistorySeries | null {
  const all = extractSectorHistory(result);
  const hit = all.find((s) => s.sectorId === sectorId);
  if (!hit) return { sectorId: sectorId as SectorId, points: [], alerts: [] };
  return hit;
}

export interface StoryEvent {
  reason: string;
  label: string;
  detectedAt: string | null;
  blockNumber: number | null;
  detail: string | null;
}

export function eventReasonLabel(reason: string, details: Record<string, unknown> | null): string {
  switch (reason) {
    case 'ANOMALY_DETECTED':
      return 'Leak alert';
    case 'QUOTA_EXCEEDED':
      return 'Quota alert';
    case 'SNAPSHOT_RECORDED':
      return 'Snapshot';
    case 'READING_REPORTED':
      return 'Reading';
    case 'DAILY_ROLLOVER': {
      const reopened = details?.valveReopened === true;
      return reopened ? 'Daily rollover · valve reopened' : 'Daily rollover';
    }
    case 'SECTOR_RESET':
      return 'Sector reset · valve reopened';
    default:
      return reason
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/^\w/, (c) => c.toUpperCase());
  }
}

/** Only incident/resolution events in the UI timeline (not snapshots, readings, admin, rollover). */
const STORY_EVENT_REASONS = new Set([
  'ANOMALY_DETECTED',
  'QUOTA_EXCEEDED',
  'SECTOR_RESET',
]);

/** Timeline rows from alert-story `blocks` (chronological). */
export function extractStoryEvents(result: unknown): StoryEvent[] {
  const events = collectEvents(result);
  const out: StoryEvent[] = [];
  for (const ev of events) {
    const reason = typeof ev.reason === 'string' ? ev.reason : '';
    if (!STORY_EVENT_REASONS.has(reason)) continue;
    const details = isRecord(ev.details) ? ev.details : null;
    out.push({
      reason,
      label: eventReasonLabel(reason, details),
      detectedAt: typeof ev.detectedAt === 'string' ? ev.detectedAt : null,
      blockNumber: asNumber(ev.blockNumber),
      detail: null,
    });
  }
  out.sort((a, b) => {
    const ta = a.detectedAt ? Date.parse(a.detectedAt) : 0;
    const tb = b.detectedAt ? Date.parse(b.detectedAt) : 0;
    return ta - tb;
  });
  return out;
}

export function storyMeta(result: unknown): {
  sectorId: string | null;
  status: string | null;
  alertBlock: number | null;
  fromBlock: number | null;
  toBlock: number | null;
  count: number;
} {
  if (!isRecord(result)) {
    return { sectorId: null, status: null, alertBlock: null, fromBlock: null, toBlock: null, count: 0 };
  }
  return {
    sectorId: typeof result.sectorId === 'string' ? result.sectorId : null,
    status: typeof result.status === 'string' ? result.status : null,
    alertBlock: asNumber(result.alertBlock),
    fromBlock: asNumber(result.fromBlock),
    toBlock: asNumber(result.toBlock),
    count: typeof result.count === 'number' ? result.count : Array.isArray(result.blocks) ? result.blocks.length : 0,
  };
}
