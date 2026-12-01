import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { SectorId } from '@hydroledger/shared';
import {
  getLiveCitizenSnapshot,
  getLiveSnapshot,
  liveCloseValve,
  liveOpenValve,
  setLiveSelectedSector,
  startLiveStore,
  subscribeLive,
} from './liveStore';
import { relayValveAction } from '@/lib/relay';
import { localSectorId } from '@/lib/localSector';
import { isAlertAcknowledgedIn } from '@/lib/alertAck';
import { useSessionStore } from '@/store/session';

export const queryKeys = {
  dashboard: ['dashboard'] as const,
  citizen: ['citizen'] as const,
};

export function useDashboardSync(): void {
  const qc = useQueryClient();
  const setActiveAlertCount = useSessionStore((s) => s.setActiveAlertCount);
  const setNetwork = useSessionStore((s) => s.setNetwork);

  useEffect(() => {
    const push = () => {
      const snap = getLiveSnapshot();
      const ack = useSessionStore.getState().acknowledgedAlertIds;
      const unackedActive = snap.alerts.filter(
        (a) => a.status === 'active' && !isAlertAcknowledgedIn(a, ack),
      );
      const adjusted = {
        ...snap,
        kpis: {
          ...snap.kpis,
          activeAlerts: unackedActive.length,
          criticalAlerts: unackedActive.filter((a) => a.severity === 'critical').length,
          warningAlerts: unackedActive.filter((a) => a.severity === 'warning').length,
        },
      };
      qc.setQueryData(queryKeys.dashboard, adjusted);
      qc.setQueryData(queryKeys.citizen, getLiveCitizenSnapshot());
      setActiveAlertCount(unackedActive.length);
      setNetwork({
        blockNumber: snap.chain.blockNumber,
        networkHealth: snap.chainConnected ? 'connected' : 'unreachable',
        chainName: `Besu ${snap.chain.chainId}`,
      });
    };
    // Subscribe first so the initial chain poll emit is not missed (Strict Mode safe).
    const unsub = subscribeLive(push);
    startLiveStore();
    push();
    return unsub;
  }, [qc, setActiveAlertCount, setNetwork]);
}

export function useDashboard() {
  useDashboardSync();
  return useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: () => getLiveSnapshot(),
    staleTime: Infinity,
  });
}

export function useCitizenDashboard() {
  useDashboardSync();
  return useQuery({
    queryKey: queryKeys.citizen,
    queryFn: () => getLiveCitizenSnapshot(),
    staleTime: Infinity,
  });
}

/** Live dashboard actions. Valve status is chain-only; Open/Close publish MQTT for local sector. */
export function useDashboardActions() {
  const adminSector = useSessionStore((s) => s.adminSector);
  const acknowledgeAlert = useSessionStore((s) => s.acknowledgeAlert);
  const sectorForCommand = adminSector ?? localSectorId();
  return {
    openValve: async (sectorId: SectorId) => {
      await relayValveAction('OPEN_VALVE', sectorForCommand);
      liveOpenValve(sectorId);
    },
    closeValve: async (sectorId: SectorId) => {
      await relayValveAction('CLOSE_VALVE', sectorForCommand);
      liveCloseValve(sectorId);
    },
    selectSector: (id: SectorId) => setLiveSelectedSector(id),
    acknowledgeAlert,
  };
}
