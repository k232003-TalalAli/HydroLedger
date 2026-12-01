import { useCallback, useState } from 'react';
import { Button } from '@/components/ui';
import { ChainQueryPanel } from '@/features/ledger/ChainQueryPanel';
import { VerifyModal } from '@/features/ledger/VerifyModal';
import { localSectorId } from '@/lib/localSector';

export function LedgerPage() {
  const [verifyOpen, setVerifyOpen] = useState(false);
  const onCloseVerify = useCallback(() => setVerifyOpen(false), []);
  const onOpenVerify = useCallback(() => setVerifyOpen(true), []);
  const localId = localSectorId();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-sans text-sm font-medium uppercase tracking-label">Ledger / Verify</h1>
        <Button variant="outline" size="sm" onClick={onOpenVerify}>
          Verify on-chain
        </Button>
      </div>
      <ChainQueryPanel />
      <VerifyModal open={verifyOpen} onClose={onCloseVerify} defaultSectorId={localId} />
    </div>
  );
}
