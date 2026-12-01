import type { Alert } from '@hydroledger/shared';

export const ACK_ALERTS_STORAGE_KEY = 'hydroledger.acknowledgedAlertIds';

/** Stable keys so ack survives refresh/restart even if list order changes. */
export function alertAckKeys(alert: Pick<Alert, 'id' | 'txHash'>): string[] {
  const keys = [alert.id];
  if (alert.txHash) keys.push(`tx:${alert.txHash.toLowerCase()}`);
  return keys;
}

export function isAlertAcknowledgedIn(
  alert: Pick<Alert, 'id' | 'txHash'>,
  acknowledgedIds: readonly string[],
): boolean {
  if (acknowledgedIds.length === 0) return false;
  const set = new Set(acknowledgedIds);
  return alertAckKeys(alert).some((k) => set.has(k));
}

export function readAcknowledgedAlertIds(): string[] {
  try {
    const raw = localStorage.getItem(ACK_ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function writeAcknowledgedAlertIds(ids: string[]): void {
  try {
    localStorage.setItem(ACK_ALERTS_STORAGE_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    /* ignore */
  }
}
