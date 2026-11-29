import { useEffect } from 'react';
import { bindWalletAccountListener, useSessionStore } from '@/store/session';

/** Hydrate persisted MetaMask session and listen for account switches. */
export function WalletBootstrap() {
  const hydrateWallet = useSessionStore((s) => s.hydrateWallet);

  useEffect(() => {
    void hydrateWallet();
    return bindWalletAccountListener();
  }, [hydrateWallet]);

  return null;
}
