import { getRelayUrl } from '@/lib/relay';

export type ChainQueryMode = 'block' | 'date' | 'alert' | 'range' | 'alertTime' | 'type';

export const CHAIN_QUERY_TYPES = [
  'alert',
  'anomaly',
  'quota',
  'normal',
  'snapshot',
  'reading',
  'rollover',
  'reset',
  'reopen',
  'admin',
] as const;

export type ChainQueryType = (typeof CHAIN_QUERY_TYPES)[number];

export interface ChainQueryParams {
  block?: string | number;
  date?: string;
  alert?: string | number;
  time?: boolean;
  range?: string;
  from?: string;
  to?: string;
  type?: string;
  sector?: string;
  utc?: boolean;
  verbose?: boolean;
}

export async function fetchChainQuery(params: ChainQueryParams): Promise<unknown> {
  const relay = getRelayUrl();
  const q = new URLSearchParams();
  if (params.block !== undefined && params.block !== '') q.set('block', String(params.block));
  if (params.date) q.set('date', params.date);
  if (params.alert !== undefined && params.alert !== '') q.set('alert', String(params.alert));
  if (params.time) q.set('time', '1');
  if (params.range) q.set('range', params.range);
  if (params.from) q.set('from', params.from);
  if (params.to) q.set('to', params.to);
  if (params.type) q.set('type', params.type);
  if (params.sector) q.set('sector', params.sector);
  if (params.utc) q.set('utc', '1');
  if (params.verbose) q.set('verbose', '1');

  let res: Response;
  try {
    res = await fetch(`${relay}/chain-query?${q.toString()}`);
  } catch {
    throw new Error('Relay unreachable. Start the relay on :4000.');
  }

  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: unknown;
    error?: string;
  };

  if (!res.ok || body.ok === false) {
    throw new Error(body.error || `Chain query failed (${res.status}).`);
  }
  return body.result;
}
