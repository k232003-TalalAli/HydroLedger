import type { Role } from '@hydroledger/shared';
import { create } from 'zustand';
import {
  getAccounts,
  hasEthereumProvider,
  requestAccounts,
  readStoredWallet,
  writeStoredWallet,
} from '@/lib/wallet';
import { readRelaySession, relayLogin, writeRelaySession, type RelaySector } from '@/lib/relay';
import {
  alertAckKeys,
  readAcknowledgedAlertIds,
  writeAcknowledgedAlertIds,
} from '@/lib/alertAck';
import { getLiveSnapshot } from '@/data/liveStore';

export type NetworkHealth = 'connected' | 'lagging' | 'unreachable';

export type WalletConnectResult =
  | { ok: true; address: string }
  | { ok: false; reason: 'no_metamask' | 'rejected' | 'not_allowlisted' | 'no_account' | 'error'; message: string };

interface SessionState {
  role: Role;
  walletAddress: string | null;
  adminSector: RelaySector;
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
  writeStoredWallet(address ?? null);
  return {
    walletAddress: address ?? null,
  };
}

export const useSessionStore = create<SessionState>((set, get) => ({
  role: 'citizen',
  walletAddress: null,
  adminSector: null,
  chainName,
  blockNumber: 1_842_901,
  networkHealth: 'connected',
  activeAlertCount: 0,
  acknowledgedAlertIds: readAcknowledgedAlertIds(),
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
      const session = await relayLogin(address);
      set({
        ...applyWallet(address),
        role: session.role === 'admin' ? 'admin' : 'citizen',
        adminSector: session.sector,
        walletReady: true,
      });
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
    writeRelaySession(null);
    set({ ...applyWallet(null), role: 'citizen', adminSector: null, walletReady: true });
  },

  hydrateWallet: async () => {
    const relay = readRelaySession();
    if (!relay) {
      set({ ...applyWallet(null), role: 'citizen', adminSector: null, walletReady: true });
      return;
    }
    const stored = readStoredWallet();
    if (!stored || !hasEthereumProvider()) {
      writeRelaySession(null);
      set({ ...applyWallet(null), role: 'citizen', adminSector: null, walletReady: true });
      return;
    }
    try {
      const accounts = await getAccounts();
      const current = accounts[0] ?? null;
      if (current && current.toLowerCase() === stored.toLowerCase()) {
        set({
          ...applyWallet(current),
          role: relay.role === 'admin' ? 'admin' : 'citizen',
          adminSector: relay.sector,
          walletReady: true,
        });
        return;
      }
      writeRelaySession(null);
      set({ ...applyWallet(null), role: 'citizen', adminSector: null, walletReady: true });
    } catch {
      writeRelaySession(null);
      set({ ...applyWallet(null), role: 'citizen', adminSector: null, walletReady: true });
    }
  },

  setNetwork: (partial) => set(partial),
  setActiveAlertCount: (activeAlertCount) => set({ activeAlertCount }),
  acknowledgeAlert: (id) =>
    set((s) => {
      const alert = getLiveSnapshot().alerts.find((a) => a.id === id);
      const extra = alert ? alertAckKeys(alert) : [id];
      const merged = new Set([...s.acknowledgedAlertIds, ...extra]);
      if (merged.size === s.acknowledgedAlertIds.length) return s;
      const acknowledgedAlertIds = [...merged];
      writeAcknowledgedAlertIds(acknowledgedAlertIds);
      return {
        acknowledgedAlertIds,
        activeAlertCount: Math.max(0, s.activeAlertCount - 1),
      };
    }),
  isAlertAcknowledged: (id) => get().acknowledgedAlertIds.includes(id),
}));

export function bindWalletAccountListener(): () => void {
  if (!hasEthereumProvider() || !window.ethereum?.on) return () => undefined;

  const onAccounts = (accounts: unknown) => {
    const list = Array.isArray(accounts) ? (accounts as string[]) : [];
    const next = list[0] ?? null;
    const relay = readRelaySession();
    if (!next || !relay || relay.address.toLowerCase() !== next.toLowerCase()) {
      writeRelaySession(null);
      useSessionStore.setState({ ...applyWallet(null), role: 'citizen', adminSector: null });
      return;
    }
    useSessionStore.setState({
      ...applyWallet(next),
      role: relay.role === 'admin' ? 'admin' : 'citizen',
      adminSector: relay.sector,
    });
  };

  window.ethereum.on('accountsChanged', onAccounts);
  return () => {
    window.ethereum?.removeListener?.('accountsChanged', onAccounts);
  };
}
