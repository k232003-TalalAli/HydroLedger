import { memo, useEffect, useState } from 'react';
import { SECTOR_IDS, type SectorId } from '@hydroledger/shared';
import { Button, Modal } from '@/components/ui';
import { verifySectorOnChain } from '@/lib/chain';

interface VerifyModalProps {
  open: boolean;
  onClose: () => void;
  defaultSectorId?: SectorId;
}

function VerifyModalInner({ open, onClose, defaultSectorId = 'Sector_B' }: VerifyModalProps) {
  const [sectorId, setSectorId] = useState<SectorId>(defaultSectorId);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setSectorId(defaultSectorId);
      setResult(null);
    }
  }, [open, defaultSectorId]);

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const v = await verifySectorOnChain(sectorId);
      setResult(v.message);
    } catch (e) {
      setResult(`◆ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Verify on-chain state"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => void run()} disabled={busy}>
            {busy ? 'Checking…' : 'Verify'}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-text">
        <p className="text-sm text-text-2">
          Reads WaterQuotaRegistry.sectorRegistry via Besu RPC. This backend has no Merkle batches.
        </p>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          Sector
          <select
            className="h-8 rounded-btn border border-border bg-bg px-2 font-mono text-sm"
            value={sectorId}
            onChange={(e) => setSectorId(e.target.value as SectorId)}
          >
            {SECTOR_IDS.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        {result ? (
          <div className="rounded-card border border-border p-3 font-mono text-sm" role="status">
            {result}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

/** Prevent live poll re-renders from remounting / resetting the sector <select>. */
export const VerifyModal = memo(VerifyModalInner, (prev, next) => {
  return (
    prev.open === next.open &&
    prev.onClose === next.onClose &&
    prev.defaultSectorId === next.defaultSectorId
  );
});
