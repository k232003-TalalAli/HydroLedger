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
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    if (open) {
      setSectorId(defaultSectorId);
      setResult(null);
      setOk(null);
    }
  }, [open, defaultSectorId]);

  const run = async () => {
    setBusy(true);
    setResult(null);
    setOk(null);
    try {
      const v = await verifySectorOnChain(sectorId);
      setResult(v.message);
      setOk(v.ok);
    } catch (e) {
      setResult(`◆ ${e instanceof Error ? e.message : String(e)}`);
      setOk(false);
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

        <div className="relative overflow-hidden rounded-card border border-border p-3 font-mono text-sm min-h-[4.5rem]">
          {busy ? <div className="verify-scan" aria-hidden /> : null}
          {result ? (
            <div className="flex items-start gap-2" role="status">
              <span
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-btn border text-xs ${
                  ok
                    ? 'border-accent text-accent'
                    : 'border-alert text-alert'
                }`}
                aria-hidden
              >
                {ok ? '✓' : '!'}
              </span>
              <p>{result}</p>
            </div>
          ) : (
            <p className="text-text-2">{busy ? 'Scanning chain…' : 'Run verify to compare UI vs registry.'}</p>
          )}
        </div>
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
