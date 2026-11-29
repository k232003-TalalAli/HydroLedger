import type { Role } from '@hydroledger/shared';
import { create } from 'zustand';
import {
  getAccounts,
  hasEthereumProvider,
  isAllowlisted,
  readStoredWallet,
  requestAccounts,
  resolveRole,
  writeStoredWallet,
} from '@/lib/wallet';

export type NetworkHealth = 'connected' | 'lagging' | 'unreachable';

export type WalletConnectResult =
  | { ok: true; address: string }
  | { ok: false; reason: 'no_metamask' | 'rejected' | 'not_allowlisted' | 'no_account' | 'error'; message: string };

interface SessionState {
  role: Role;
  walletAddress: string | null;
  chainName: string;
  blockNumber: number | null;
  networkHealth: NetworkHealth;
  activeAlertCount: number;
  acknowledgedAlertIds: string[];
  walletReady: boolean;
  connectWallet: () => Promise<WalletConnectResult>;
  disconnectWallet: () => void;
  hydrateWallet: () => Promise<void>;
  setNetwork: (
    partial: Partial<Pick<SessionState, 'chainName' | 'blockNumber' | 'networkHealth'>>,
  ) => void;
  setActiveAlertCount: (count: number) => void;
  acknowledgeAlert: (id: string) => void;
  isAlertAcknowledged: (id: string) => boolean;
}

const chainName = import.meta.env.VITE_CHAIN_NAME ?? 'Besu 1338';

function applyWallet(address: string | null) {
  writeStoredWallet(address);
  return {
    walletAddress: address,
    role: resolveRole(address) as Role,
  };
}

export const useSessionStore = create<SessionState>((set, get) => ({
  role: 'citizen',
  walletAddress: null,
  chainName,
  blockNumber: 1_842_901,
  networkHealth: 'connected',
  activeAlertCount: 0,
  acknowledgedAlertIds: [],
  walletReady: false,

  connectWallet: async () => {
    if (!hasEthereumProvider()) {
      return {
        ok: false,
        reason: 'no_metamask',
        message: 'Install the MetaMask browser extension to connect as admin.',
      };
    }
    try {
      const accounts = await requestAccounts();
      const address = accounts[0] ?? null;
      if (!address) {
        return { ok: false, reason: 'no_account', message: 'No MetaMask account returned.' };
      }
      if (!isAllowlisted(address)) {
        set({ ...applyWallet(null), walletReady: true });
        return {
          ok: false,
          reason: 'not_allowlisted',
          message: 'Wallet not authorized as admin.',
        };
      }
      set({ ...applyWallet(address), walletReady: true });
      return { ok: true, address };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wallet connection failed.';
      if (/user rejected|denied/i.test(msg)) {
        return { ok: false, reason: 'rejected', message: 'Connection cancelled.' };
      }
      return { ok: false, reason: 'error', message: msg };
    }
  },

  disconnectWallet: () => {
    set({ ...applyWallet(null), walletReady: true });
  },

  hydrateWallet: async () => {
    const stored = readStoredWallet();
    if (!stored || !hasEthereumProvider()) {
      set({ ...applyWallet(null), walletReady: true });
      return;
    }
    try {
      const accounts = await getAccounts();
      const current = accounts[0] ?? null;
      if (current && current === stored && isAllowlisted(current)) {
        set({ ...applyWallet(current), walletReady: true });
        return;
      }
      set({ ...applyWallet(null), walletReady: true });
    } catch {
      set({ ...applyWallet(null), walletReady: true });
    }
  },

  setNetwork: (partial) => set(partial),
  setActiveAlertCount: (activeAlertCount) => set({ activeAlertCount }),
  acknowledgeAlert: (id) =>
    set((s) =>
      s.acknowledgedAlertIds.includes(id)
        ? s
        : { acknowledgedAlertIds: [...s.acknowledgedAlertIds, id] },
    ),
  isAlertAcknowledged: (id) => get().acknowledgedAlertIds.includes(id),
}));

export function bindWalletAccountListener(): () => void {
  if (!hasEthereumProvider() || !window.ethereum?.on) return () => undefined;

  const onAccounts = (accounts: unknown) => {
    const list = Array.isArray(accounts) ? (accounts as string[]).map((a) => a.toLowerCase()) : [];
    const next = list[0] ?? null;
    if (!next || !isAllowlisted(next)) {
      useSessionStore.setState({ ...applyWallet(null) });
      return;
    }
    useSessionStore.setState({ ...applyWallet(next) });
  };

  window.ethereum.on('accountsChanged', onAccounts);
  return () => {
    window.ethereum?.removeListener?.('accountsChanged', onAccounts);
  };
}
