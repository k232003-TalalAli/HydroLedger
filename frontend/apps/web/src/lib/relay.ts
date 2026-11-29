import { getAddress } from 'ethers';

export type RelayRole = 'admin' | 'citizen';
export type RelaySector = 'Sector_A' | 'Sector_B' | 'Sector_C' | null;

export interface RelaySession {
  token: string;
  role: RelayRole;
  sector: RelaySector;
  address: string;
  expiresAt: number;
}

const SESSION_KEY = 'hydroledger.relaySession';

export function getRelayUrl(): string {
  return import.meta.env.VITE_RELAY_URL || 'http://127.0.0.1:4000';
}

export function readRelaySession(): RelaySession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as RelaySession;
    if (!v?.token || !v?.address || !v?.role || !v?.expiresAt) return null;
    if (Date.now() >= v.expiresAt) return null;
    return v;
  } catch {
    return null;
  }
}

export function writeRelaySession(session: RelaySession | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(SESSION_KEY);
      return;
    }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage failures
  }
}

function buildSiweMessage(address: string, nonce: string, chainId: number): string {
  const domain = window.location.host;
  const uri = window.location.origin;
  const issuedAt = new Date().toISOString();
  return `${domain} wants you to sign in with your Ethereum account:
${address}

Sign in to HydroLedger.

URI: ${uri}
Version: 1
Chain ID: ${chainId}
Nonce: ${nonce}
Issued At: ${issuedAt}`;
}

export async function relayLogin(address: string): Promise<RelaySession> {
  const relay = getRelayUrl();
  const checksumAddress = getAddress(address);
  const chainId = Number(import.meta.env.VITE_CHAIN_ID || 1338);
  const nonceRes = await fetch(`${relay}/auth/nonce?address=${encodeURIComponent(checksumAddress)}`);
  if (!nonceRes.ok) {
    throw new Error('Could not get login nonce from relay.');
  }
  const nonceBody = (await nonceRes.json()) as { nonce: string };
  const message = buildSiweMessage(checksumAddress, nonceBody.nonce, chainId);
  const sig = (await window.ethereum?.request?.({
    method: 'personal_sign',
    params: [message, checksumAddress],
  })) as string | undefined;
  if (!sig) {
    throw new Error('MetaMask did not return a signature.');
  }

  const loginRes = await fetch(`${relay}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, signature: sig }),
  });
  const body = (await loginRes.json()) as {
    token?: string;
    role?: RelayRole;
    sector?: RelaySector;
    expiresIn?: number;
    error?: string;
  };
  if (!loginRes.ok || !body.token || !body.role) {
    throw new Error(body.error || 'Relay login failed.');
  }
  const session: RelaySession = {
    token: body.token,
    role: body.role,
    sector: body.sector ?? null,
    address: checksumAddress,
    expiresAt: Date.now() + Number(body.expiresIn || 900) * 1000,
  };
  writeRelaySession(session);
  return session;
}

export async function relayValveAction(action: 'OPEN_VALVE' | 'CLOSE_VALVE', sector?: string): Promise<void> {
  const session = readRelaySession();
  if (!session?.token) {
    throw new Error('Login expired. Reconnect wallet.');
  }
  const relay = getRelayUrl();
  const res = await fetch(`${relay}/valve`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${session.token}`,
    },
    body: JSON.stringify({ action, ...(sector ? { sector } : {}) }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Valve ${action} request failed.`);
  }
}
