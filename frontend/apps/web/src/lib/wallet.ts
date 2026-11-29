import type { Role } from '@hydroledger/shared';

export const WALLET_STORAGE_KEY = 'hydroledger.walletAddress';

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

export function getAdminAllowlist(): string[] {
  const raw = import.meta.env.VITE_ADMIN_ADDRESSES ?? '';
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^0x[a-f0-9]{40}$/.test(s));
}

export function isAllowlisted(address: string | null | undefined): boolean {
  if (!address) return false;
  return getAdminAllowlist().includes(address.toLowerCase());
}

export function resolveRole(address: string | null | undefined): Role {
  return isAllowlisted(address) ? 'admin' : 'citizen';
}

export function hasEthereumProvider(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ethereum);
}

export async function requestAccounts(): Promise<string[]> {
  if (!window.ethereum) {
    throw new Error('MetaMask not found. Install the MetaMask browser extension.');
  }
  const accounts = (await window.ethereum.request({
    method: 'eth_requestAccounts',
  })) as string[];
  return accounts.map((a) => a.toLowerCase());
}

export async function getAccounts(): Promise<string[]> {
  if (!window.ethereum) return [];
  const accounts = (await window.ethereum.request({
    method: 'eth_accounts',
  })) as string[];
  return accounts.map((a) => a.toLowerCase());
}

export function readStoredWallet(): string | null {
  try {
    const v = localStorage.getItem(WALLET_STORAGE_KEY);
    if (!v || !/^0x[a-fA-F0-9]{40}$/.test(v)) return null;
    return v.toLowerCase();
  } catch {
    return null;
  }
}

export function writeStoredWallet(address: string | null): void {
  try {
    if (!address) localStorage.removeItem(WALLET_STORAGE_KEY);
    else localStorage.setItem(WALLET_STORAGE_KEY, address.toLowerCase());
  } catch {
    /* ignore quota / private mode */
  }
}
