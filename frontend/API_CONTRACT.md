# HydroLedger integration contract (backend = source of truth)

The dashboard does **not** call a REST API. The backend publishes MQTT and writes Besu contracts. The frontend reads those channels (live only).

## Channels

| Channel | Address | Topics / calls |
| ------- | ------- | -------------- |
| MQTT | `mqtt://127.0.0.1:1883` | `sensor/flow`, `actuation/valve` |
| Bridge (frontend-owned) | `ws://127.0.0.1:8787` | Forwards MQTT ↔ browser |
| Besu JSON-RPC | `http://127.0.0.1:8545` (A sector often `:8546`) | `sectorRegistry`, events, `latestSnapshot` |
| Relay | `http://127.0.0.1:4000` | Wallet auth + Ledger chain-query API |

## MQTT payloads

```json
{ "node_id": "Upstream_Master", "flow_rate": 20.0 }
{ "node_id": "Sector_B", "flow_rate": 20.0 }
{ "command": "CLOSE_VALVE", "reason": "ANOMALY_DETECTED" }
{ "command": "OPEN_VALVE" }
```

Reasons: `ANOMALY_DETECTED`, `QUOTA_EXCEEDED`, `OWNER_RESET`, `DAILY_ROLLOVER`.

## On-chain (chainId 1338)

- `WaterQuotaRegistry` — `0xADc48A06940CB4F9066d66891170BE573b47453B`
- `WaterTelemetryLog` — `0x9Ce5460C7A51548757a0A42BCCd19c998C27188B`
- **Source of truth:** `hydro-contracts/deployments/besu.json`. After redeploy, update `frontend/.env` `VITE_REGISTRY_ADDRESS` / `VITE_TELEMETRY_ADDRESS` on every laptop (and restart Vite). A stale telemetry address leaves remotes at 0 while local MQTT still looks fine.
- Flows/volumes scaled **×100**
- Sectors: `Sector_A`, `Sector_B`, `Sector_C`
- Alert reasons: `ANOMALY_DETECTED`, `QUOTA_EXCEEDED`
- Telemetry cadence: every **2 minutes** the aggregator writes a window **average** (`SnapshotRecorded` / `latestSnapshot`) and the window's **last tick** (`ReadingRecorded`). Contract minimum gap between averages is **100 s**. Live join also posts one immediate reading when `peers >= 2`.
- Flow charts and alert stories use **readings** (plus breach details / zero markers), not averages. Overview cards may prefer the latest average when fresher than the remote stale window (~5 min).
- **No Merkle roots** in this backend

## Frontend data path

- ethers poll of Besu + MQTT via `apps/bridge` → `liveStore` → TanStack Query
- Ledger **Chain query** panel uses the relay (`VITE_RELAY_URL`) against the same queries as `hydro-contracts` `chain-query.js`
- No in-browser mock / offline simulator

## Backend repo

Treat repo-root backend packages (`middleware/`, `blockchain/`, etc.) as **read-only** unless a change is explicitly agreed (e.g. aggregator zero-flow patch).
