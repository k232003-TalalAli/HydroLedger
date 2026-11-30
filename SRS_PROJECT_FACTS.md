# HydroLedger — SRS Project Facts (repo-verified)

> Generated from repository inspection only. Every factual claim cites evidence. Status tags: **[IMPLEMENTED]**, **[PARTIAL]**, **[MOCKED/SIMULATED]**, **[PLANNED/TODO]**, **[REMOVED/NO LONGER PRESENT]**.

**Snapshot commit:** `fe4898c75cafbac763c1904d39cc5f8d5ae06216` (2026-11-29 21:30:21 +0500) — `Remove deprecated TypeScript baseUrl from web tsconfig.` [`git log -1`]

---

# 0. Project identity

- **Final project name:** HydroLedger [README.md]
- **Version / commit:** `fe4898c75cafbac763c1904d39cc5f8d5ae06216` [git]
- **Last commit date:** 2026-11-29 21:30:21 +0500 [git]
- **Git authors (names only):** danyalAhmed4; Syed Umer Taiyab; Talal Ali [git log]
- **Languages / frameworks:** Solidity 0.8.24 + Hardhat 2.29.2 [hydro-contracts/hardhat.config.js, package.json]; Node.js (aggregator, bridge, relay, valve-gateway, owner-reset) [middleware/, frontend/apps/bridge/, relay/, valve-gateway/]; React 18 + Vite 5 + TypeScript [frontend/apps/web/package.json]; Hyperledger Besu (Docker) QBFT [blockchain/besu-setup/docker-compose.yml, genesis.json]; Mosquitto MQTT [broker/README.md]; Node-RED simulation [simulation/README.md]
- **Firmware folder:** NOT FOUND IN REPO (no `firmware/`, no PlatformIO) [glob]

## Top-level structure (one-line purpose)

| Path | Purpose |
| --- | --- |
| `blockchain/` | Besu QBFT private network (Docker compose, genesis, chain-client helpers) [blockchain/README.md] |
| `broker/` | Mosquitto install/docs for local MQTT [broker/README.md] |
| `frontend/` | React dashboard + MQTT↔WS bridge monorepo [frontend/README.md] |
| `hydro-contracts/` | WaterQuotaRegistry + WaterTelemetryLog, Hardhat deploy/tests [hydro-contracts/README.md] |
| `middleware/` | Per-sector aggregator + owner-reset watcher [middleware/README.md] |
| `relay/` | SIWE login, JWT, HMAC-signed valve command publish [relay/src/index.js] |
| `valve-gateway/` | Verify HMAC envelopes and republish legacy `actuation/valve` [valve-gateway/src/index.js] |
| `scripts/` | Shared local secret generation for relay/gateway [scripts/localSecrets.js] |
| `simulation/` | Node-RED flow JSON + leak trigger helpers [simulation/README.md] |
| `Instructions.md` | Laptop B/C setup runbook [Instructions.md] |
| `README.md` | System architecture and ops overview [README.md] |
| `.github/workflows/ci.yml` | Frontend CI (lint/typecheck/test/build) [.github/workflows/ci.yml] |

## How to run each component (from docs/code)

| Component | How (as documented) | Evidence |
| --- | --- | --- |
| Besu nodes | Docker compose under `blockchain/besu-setup` with laptop env | [blockchain/besu-setup/docker-compose.yml], [Instructions.md] |
| Mosquitto | Install + `broker/mosquitto.conf` (file may be local-generated; gitignored name in `.gitignore`) | [broker/README.md], [.gitignore] |
| Aggregator | From `middleware/`: `node aggregator.js` with `.env` | [middleware/README.md] |
| Owner reset (Laptop A) | `node owner-reset.js` from `middleware/` | [middleware/README.md] |
| Node-RED sim | Import `simulation/flows*.json` | [simulation/README.md] |
| Frontend bridge | `pnpm --filter @hydroledger/bridge dev` | [frontend/README.md] |
| Frontend web | `pnpm --filter @hydroledger/web dev` → http://localhost:5173 | [frontend/README.md] |
| Relay | `npm install` / `npm start` in `relay/` | [frontend/README.md], [relay/package.json] |
| Valve-gateway | `npm install` / `npm start` in `valve-gateway/` | [frontend/README.md], [valve-gateway/package.json] |
| Contracts | Hardhat compile/test/deploy from `hydro-contracts/` | [hydro-contracts/package.json] |

---

# 1. What changed since the original proposal

| Area | Original plan | Current implementation | Status | Evidence |
| --- | --- | --- | --- | --- |
| Hardware / sensors | ESP32 + YF-S201 | No firmware in repo; Node-RED publishes flow; ESP32 described as optional future | **[MOCKED/SIMULATED]** / **[PLANNED/TODO]** for real HW | [simulation/README.md], [broker/README.md §8], no `firmware/` |
| Edge firmware | ECDSA-signed telemetry | No device signing code in repo | **[REMOVED/NO LONGER PRESENT]** | glob / grep for ESP32 firmware |
| Transport | MQTT/TLS | Local Mosquitto; anonymous `127.0.0.1:1883`; optional LAN auth on 1884 for ESP32 (docs) | **[PARTIAL]** (TLS not verified as required in active default) | [broker/README.md], [frontend/API_CONTRACT.md] |
| Middleware | Node.js + InfluxDB | Node aggregator; **no InfluxDB** | **[IMPLEMENTED]** edge; DB **[REMOVED/NO LONGER PRESENT]** | [middleware/aggregator.js], grep InfluxDB → docs only absence |
| Database | InfluxDB | File state under `STATE_DIR` + chain events; no time-series DB | **[REMOVED/NO LONGER PRESENT]** | [middleware/aggregator.js `STATE_DIR`], API_CONTRACT |
| Leak detection | ΔQ leak detection | `deltaQ = upstream − downstream`; breach if `deltaQ > leakThreshold` for `BREACH_CONSECUTIVE` ticks | **[IMPLEMENTED]** | [middleware/aggregator.js `evaluate`/`triggerBreach`] |
| Blockage detection | (proposal) | NOT FOUND IN REPO as separate algorithm | **[REMOVED/NO LONGER PRESENT]** | grep |
| Merkle batching | Merkle tree + root on chain | Backend has **no Merkle batches**; shared `merkle.ts` is FNV demo only | **[REMOVED/NO LONGER PRESENT]** live; **[MOCKED/SIMULATED]** demo helper | [frontend/API_CONTRACT.md], [frontend/packages/shared/src/merkle.ts], [README.md] |
| Blockchain | Private EVM (Hardhat) | Private **Hyperledger Besu QBFT**, chainId **1338**; Hardhat used for compile/test/deploy tooling | **[IMPLEMENTED]** | [genesis.json], [hardhat.config.js], [deployments/besu.json] |
| Smart contracts | StateHashAnchor, WaterQuotaRegistry | **WaterQuotaRegistry** + **WaterTelemetryLog**; no StateHashAnchor.sol | **[IMPLEMENTED]** registry/telemetry; StateHashAnchor **[REMOVED/NO LONGER PRESENT]** | [hydro-contracts/contracts/], glob |
| Quota governance | Quotas | On-chain daily quota + rollover; demo day length 600s | **[IMPLEMENTED]** | [WaterQuotaRegistry.sol], [deployments/besu.json] |
| Valve actuation / relayer | Relayer to ESP32 | Aggregator publishes MQTT `CLOSE_VALVE` first; UI path via relay→HMAC gateway→`actuation/valve`; physical ESP32 optional | **[IMPLEMENTED]** MQTT path; HW **[PARTIAL]** | [aggregator.js], [relay/src/index.js], [valve-gateway/src/index.js] |
| Authentication | (wallet/other) | MetaMask SIWE → relay JWT; role from owner address or `reporterSector` | **[IMPLEMENTED]** | [relay/src/index.js], [frontend/apps/web/src/lib/relay.ts] |
| Dashboard | Next.js + Ethers | **Vite + React** (not Next.js) + ethers v6 | **[IMPLEMENTED]** (stack changed) | [frontend/apps/web/package.json] |
| Operator role | Operator/admin/citizen | Roles are **`citizen` and `admin` only** (no `operator` in roles.ts) | **[REMOVED/NO LONGER PRESENT]** operator | [frontend/packages/shared/src/roles.ts] |
| Citizen view | Citizen UI | Citizen = default role with reduced nav; no separate `/public` route | **[IMPLEMENTED]** via RBAC | [router.tsx], [roles.ts] |
| Reports | Reports | CSV download of current snapshot | **[IMPLEMENTED]** | [ReportsPage.tsx] |
| NEW: relay + valve-gateway | — | Auth + signed valve command path | **[IMPLEMENTED]** | [relay/], [valve-gateway/] |
| NEW: owner-reset.js | — | Laptop A auto `resetSector` on OPEN request | **[IMPLEMENTED]** | [middleware/owner-reset.js], [middleware/README.md] |

---

# 2. System purpose and current scope

## What the system does today

HydroLedger runs a three-sector water-distribution demo on a private Besu chain. Each laptop runs one sector aggregator that consumes MQTT flow readings, detects leaks (ΔQ) and quota overruns, closes the valve over MQTT immediately, then writes state to `WaterQuotaRegistry`. Periodic snapshots go to `WaterTelemetryLog`. A React dashboard polls Besu and mirrors local MQTT via a WebSocket bridge. Admin users authenticate with MetaMask through a SIWE/JWT relay; Isolate/Open commands are HMAC-gated through valve-gateway onto `actuation/valve`. Sensors are Node-RED-simulated unless optional ESP32s are wired to Mosquitto. Reopening after a leak requires an on-chain owner reset (manual or `owner-reset.js`). [README.md], [middleware/aggregator.js], [frontend/README.md]

## IN SCOPE

- Per-sector MQTT aggregation, EMA smoothing, leak/quota close-first [aggregator.js] **[IMPLEMENTED]**
- Besu QBFT private chain + two contracts [blockchain/, hydro-contracts/] **[IMPLEMENTED]**
- Live React dashboard (overview/flow/alerts/quotas/ledger/valves/reports/admin) [router.tsx] **[IMPLEMENTED]**
- SIWE admin auth + HMAC valve command path [relay/, valve-gateway/] **[IMPLEMENTED]**
- Node-RED simulation + leak trigger scripts [simulation/] **[MOCKED/SIMULATED]**
- CSV report export [ReportsPage.tsx] **[IMPLEMENTED]**
- On-chain verify modal (registry read, not Merkle) [VerifyModal.tsx] **[IMPLEMENTED]**

## OUT OF SCOPE / NOT BUILT

- ESP32 firmware, YF-S201 calibration, ECDSA device signatures — NOT FOUND IN REPO
- InfluxDB / any TSDB — NOT FOUND IN REPO
- `StateHashAnchor` contract — NOT FOUND IN REPO
- Live Merkle batch anchoring — explicitly absent [API_CONTRACT.md]
- Next.js app — NOT FOUND (Vite React instead)
- Separate blockage detector — NOT FOUND IN REPO
- Pressure sensors — NOT FOUND IN REPO
- Production TLS-required MQTT for default localhost listener — docs describe optional LAN auth [broker/README.md] **[PARTIAL]**
- `frontend/apps/api` — stub only [frontend/apps/api/README.md] **[PLANNED/TODO]/stub**
- In-browser mocks folder — NOT FOUND (`apps/web/src/mocks` absent); API_CONTRACT says live-only

## Hardware vs simulator

- **Primary today:** Node-RED simulation [simulation/README.md] **[MOCKED/SIMULATED]**
- **Optional real devices:** ESP32 via Mosquitto LAN listener 1884 (documentation only; no firmware sources) [broker/README.md] **[PLANNED/TODO]**

---

# 3. Architecture

## Components

| Component | Role | Interfaces |
| --- | --- | --- |
| Node-RED / ESP32 | Publish flow; observe valve cmds | MQTT `sensor/flow`, `actuation/valve` |
| Mosquitto | Local broker | `:1883` (and optional `:1884`) |
| `aggregator.js` | Detect breach, MQTT close, chain write | MQTT + JSON-RPC |
| `owner-reset.js` | Owner `resetSector` on OPEN | MQTT + JSON-RPC |
| Besu nodes | Private ledger | RPC `:8545`/`:8546`, P2P `:30303` |
| `apps/bridge` | MQTT ↔ browser | WS `:8787` |
| `apps/web` | Dashboard | HTTP Vite `:5173`, ethers RPC, WS bridge, relay HTTP |
| `relay` | Auth + command publish | HTTP `:4000`, MQTT `valves/{sector}/command` |
| `valve-gateway` | Verify + republish | MQTT command topic → `actuation/valve` |

## Text data-flow

1. Sensor/sim → MQTT `sensor/flow` `{node_id, flow_rate}` [API_CONTRACT.md]
2. Aggregator EMA + evaluate → on breach: MQTT `CLOSE_VALVE` then `updateSectorState` [aggregator.js]
3. Telemetry snapshots → `recordSnapshot` every ~4 min [aggregator.js]
4. Bridge forwards MQTT to browser WS; web polls registry/telemetry every 1s [liveStore.ts `CHAIN_POLL_MS = 1000`]
5. Admin Isolate → web → relay `POST /valve` → MQTT HMAC envelope → gateway → `actuation/valve` → aggregator CLOSE path [relay/src/index.js], [valve-gateway/src/index.js], [aggregator.js `onValveMessage`]
6. Admin Open → same path with `OPEN_VALVE`; aggregator stays locked until chain open; `owner-reset.js` may call `resetSector` [aggregator.js], [owner-reset.js]

## Deployment layout (ports / env **names**)

| Service | Port / bind | Env names (no secrets) |
| --- | --- | --- |
| Besu RPC | `8545` / `8546` | `RPC_URL`, compose `RPC_PORT_*`, `MY_IP`, `N1`, `N2`, `BOOTNODES_FLAG_*` [docker-compose.yml] |
| Besu P2P | `30303` / `30304` | `P2P_PORT_*` |
| Mosquitto | `1883` (+ optional `1884`) | [broker/README.md] |
| Bridge WS | `8787` | `MQTT_URL`, `BRIDGE_PORT` [bridge/src/index.js] |
| Vite web | `5173` | `VITE_*` [frontend/.env.example] |
| Relay | `4000` | `PORT`, `ALLOWED_ORIGIN`, `SIWE_DOMAIN`, `JWT_*`, `COMMAND_HMAC_SECRET`, `RPC_URL`, `CHAIN_ID`, `REGISTRY_ADDRESS`, `OWNER_ADDRESS`, `COMMAND_BROKER_SECTOR_*` [relay/.env.example] |
| Valve-gateway | (MQTT only) | `SECTOR_ID`, `COMMAND_BROKER_URL`, `LOCAL_BROKER_URL`, `COMMAND_HMAC_SECRET`, `MAX_COMMAND_AGE_SECONDS` [valve-gateway/.env.example] |
| Aggregator | — | `DRY_RUN`, `MQTT_BROKER_URL`, `RPC_URL`, `PRIVATE_KEY`/`KEYSTORE_*`, `CONTRACT_ADDRESS`, `TELEMETRY_CONTRACT_ADDRESS`, `SECTOR_ID`, `UPSTREAM_NODE_ID`, `EXPECTED_DOWNSTREAM`, `LEAK_THRESHOLD`, `DAILY_QUOTA_LIMIT`, `DAY_*`, `EVAL_INTERVAL_SEC`, `STALE_AFTER_SEC`, `BREACH_CONSECUTIVE`, `SNAPSHOT_INTERVAL_MIN`, `CHAIN_POLL_SEC`, `STATE_DIR` [aggregator.js `loadConfig`] |

## Third-party dependencies (exact from package.json where pinned)

| Package | Version | Where | Purpose |
| --- | --- | --- | --- |
| hardhat | 2.29.2 | hydro-contracts | Compile/test/deploy |
| @nomicfoundation/hardhat-toolbox | 6.1.2 | hydro-contracts | Hardhat plugins |
| ethers | 6.17.0 (contracts/middleware); ^6.17.0 web; ^6.13.4 relay | chain/UI/relay | EVM client |
| dotenv | 16.4.7 / ^18.0.10 | various | Env loading |
| mqtt | ^5.16.1 / ^5.10.4 | middleware/bridge/relay/gateway | MQTT |
| ws | ^8.18.0 | bridge | WebSocket server |
| react / react-dom | ^18.3.1 | web | UI |
| vite | ^5.4.11 | web | Bundler |
| @tanstack/react-query | ^5.62.8 | web | Query cache |
| zustand | ^5.0.2 | web | Session store |
| express | ^4.21.2 | relay | HTTP API |
| siwe | ^3.0.0 | relay | Sign-In with Ethereum |
| jsonwebtoken | ^9.0.2 | relay | JWT |
| express-rate-limit | ^7.5.0 | relay | `/valve` rate limit |
| cors | ^2.8.5 | relay | CORS |
| hyperledger/besu | `latest` image tag | docker-compose | Chain node |
| typescript | ^5.7.2 | frontend root | Types |
| vitest | ^2.1.8 | web/shared | Unit tests |
| pnpm | 9.15.9 | packageManager | Frontend workspace |

---

# 4. Hardware and firmware (if present)

- **Boards / sensors / relays / pin maps / calibration / ECDSA / key storage on device:** NOT FOUND IN REPO (no firmware sources).
- **Simulator:** Node-RED flows publish `Upstream_Master` + one downstream sector to `sensor/flow`; buttons for leak / corrupt-spike / valve-reset; listens on `actuation/valve` [simulation/README.md] **[MOCKED/SIMULATED]**
- **Payload format (exact):** `{"node_id":"Sector_B","flow_rate":20.0}`; valve `{"command":"CLOSE_VALVE","reason":"ANOMALY_DETECTED"}` or `"QUOTA_EXCEEDED"`; open `{"command":"OPEN_VALVE"}` (+ reasons `OWNER_RESET` / `DAILY_ROLLOVER` when aggregator publishes) [API_CONTRACT.md], [broker/README.md]
- **Topics:** `sensor/flow`, `actuation/valve` [constants.ts]
- **Optional ESP32 LAN MQTT:** port **1884**, user `sensor`, ACL publish `sensor/flow` / subscribe `actuation/valve` [broker/README.md] **[PLANNED/TODO]** relative to missing firmware
- **Pressure sensor:** NOT FOUND IN REPO

---

# 5. Middleware / backend

## Services / modules

- `middleware/aggregator.js` — main edge service **[IMPLEMENTED]**
- `middleware/owner-reset.js` — owner reopen watcher **[IMPLEMENTED]**
- `middleware/diagnose-snapshot.js` — diagnostic helper **[IMPLEMENTED]**
- `relay/src/index.js` — auth + valve API **[IMPLEMENTED]**
- `valve-gateway/src/index.js` — command verifier **[IMPLEMENTED]**
- `frontend/apps/bridge/src/index.js` — MQTT↔WS **[IMPLEMENTED]**
- `frontend/apps/api` — empty stub [README] **[PLANNED/TODO]**

## REST endpoints (relay only in this stack)

| Method | Path | Auth | Purpose | Body / response (key fields) |
| --- | --- | --- | --- | --- |
| GET | `/health` | none | RPC reachability | `{ok, block}` or 503 [relay/src/index.js] |
| GET | `/auth/nonce?address=` | none | SIWE nonce | `{nonce, domain, chainId}` |
| POST | `/auth/login` | SIWE message+sig | Issue JWT | `{token, role, sector, expiresIn}` |
| POST | `/valve` | Bearer JWT admin | Publish valve cmd | `{action, sector?}` → `{ok, nonce}`; rate limit 10/min |

No other REST API for telemetry/alerts in middleware [API_CONTRACT.md].

## WebSocket (bridge)

- Server port `BRIDGE_PORT` default 8787 [bridge/src/index.js]
- Outbound message types: `bridge.hello`, `bridge.status`, `mqtt`, `mqtt.published`, `error`
- Inbound: `mqtt.publish` with `{topic, payload}` (legacy path; admin UI now prefers relay)

## MQTT subscriptions / publications

| Actor | Subscribe | Publish |
| --- | --- | --- |
| Aggregator | `sensor/flow`, `actuation/valve` | `CLOSE_VALVE`/`OPEN_VALVE` on `actuation/valve`; zero flows on `sensor/flow` [aggregator.js] |
| Bridge | `sensor/flow`, `actuation/valve` | optional client publishes |
| Relay | — | `valves/{Sector_X}/command` QoS 1 [relay/src/index.js] |
| Valve-gateway | `valves/{SECTOR_ID}/command` | `actuation/valve` legacy `{command, reason:"UI_OPERATOR"}` [valve-gateway/src/index.js] |
| owner-reset | `actuation/valve` (multi-broker) | — (chain txs) [middleware/README.md] |

## Validation / security in edge path

- Aggregator flow schema: JSON with `node_id` + numeric `flow_rate` [aggregator.js]
- Gateway: HMAC-SHA256 over `sector|command|nonce|issuedAt|requestedBy`; reject stale (`MAX_COMMAND_AGE_SECONDS` default 60, future skew -10s); nonce replay set [valve-gateway/src/index.js]
- Relay SIWE: nonce expiry 5 minutes; one-time nonce; domain/chain checks [relay/src/index.js]
- Device ECDSA verification: NOT FOUND IN REPO

## Leak / quota detection (exact)

- EMA: `cleaned = ALPHA * flowRate + (1-ALPHA) * previous` with `ALPHA = 0.7` [aggregator.js]
- Volume: `dailyVolumeUsed += (cleaned/60)*dt` on upstream ticks; `dt` capped by `STALE_AFTER_SEC` [aggregator.js]
- `deltaQ = upstream - downstream` [evaluate]
- Leak if `deltaQ > state.leakThreshold` for `breachConsecutive` ticks (default threshold 5.0 L/min, consecutive 2) [loadConfig/evaluate]
- Quota if `dailyVolumeUsed > state.quota` (default quota 5000 L from env; chain quota preferred when synced) [evaluate]
- Close-first: lock → publish CLOSE → zero flows → queue chain write [triggerBreach]
- Detection latency measurement tooling: NOT FOUND IN REPO (only eval interval 2s × consecutive ticks as configured bound)

## Merkle batching

- **Not in live backend** [API_CONTRACT.md] **[REMOVED/NO LONGER PRESENT]**
- Demo FNV helpers only [merkle.ts] **[MOCKED/SIMULATED]**

## Relayer (valve-gateway + owner-reset)

- valve-gateway: verify envelope → publish `actuation/valve` [valve-gateway/src/index.js]
- owner-reset: on non-self OPEN_VALVE while chain closed → `resetSector` as owner [middleware/README.md] **[IMPLEMENTED]**
- Edge command auth to ESP32 beyond MQTT topic: NOT FOUND IN REPO (no device challenge/response)

## Reports/export

- Frontend CSV only [ReportsPage.tsx]; no backend report service

## Database

- No InfluxDB/Postgres/Mongo in code
- Aggregator persists JSON state under `STATE_DIR` (default `./state`) [aggregator.js]
- Chain holds sector state + events; telemetry latest snapshot mapping [contracts]

---

# 6. Blockchain and smart contracts

## Network

- **Hyperledger Besu**, QBFT, `chainId: 1338` [genesis.json], [hardhat.config.js `networks.besu`]
- Block period 2s; empty block period 3600s; epoch 30000; request timeout 4s [genesis.json `qbft`]
- `london` EVM; `zeroBaseFee` / `gasPrice: 0` [genesis.json], [hardhat.config.js]
- 4 validators across laptops (docs) [README.md]; compose services `node_a` / `node_b` profile `two` [docker-compose.yml]
- Deploy tooling: Hardhat network `besu` [hardhat.config.js]

## Deployed addresses (from repo file; private net)

[hydro-contracts/deployments/besu.json]:

- registry: `0xADc48A06940CB4F9066d66891170BE573b47453B`
- telemetry: `0x597aa018401944D9D36Eca15d1ae5b5a532ABe04`
- deployer: `0x837C669BC2d402cac4Ef70555B17adbFa41eB31b`
- `dayLengthSeconds`: `"600"`
- `minSnapshotIntervalSeconds`: `"210"`

## Contract: WaterQuotaRegistry [WaterQuotaRegistry.sol]

- **Purpose:** Audit record for sector flow/quotas/valve-closed flag; **never actuates hardware** (comment)
- **State:** `sectorRegistry`, `owner`, `leakThreshold` default **500** (×100 → 5.0 L/min), `dayOffsetSeconds`, immutable `dayLengthSeconds`, `manualDayShift`, `sectorExists`, `reporterSector`, `closeCause` (0/1/2), `quotaDay`
- **Struct SectorState:** upstream/downstream/deltaQ/dailyVolumeUsed/dailyQuotaLimit/isValveClosed/lastUpdated (flows×100)
- **Roles:** `onlyOwner`; reporters via `reporterSector`
- **Functions (external/public):** `addSector`, `setSectorQuota`, `setLeakThreshold`, `setDayOffsetSeconds`, `addReporter`, `removeReporter`, `transferOwnership`, `updateSectorState`, `advanceDay`, `rolloverQuotaDay`, `resetSector`, `currentDay`, `isReporter`
- **Close rules in `updateSectorState`:** if `computed > leakThreshold` → close cause 1 + `SectorAlert(...,"ANOMALY_DETECTED")`; else if `dailyVolumeUsed > dailyQuotaLimit` → cause 2 + `"QUOTA_EXCEEDED"`
- **`rolloverQuotaDay`:** advances day; reopens only if closeCause==2 (quota)
- **`resetSector`:** owner reopen; clears volume/cause
- **`currentDay`:** `(block.timestamp + dayOffsetSeconds) / dayLengthSeconds + manualDayShift`
- **Events:** SectorAlert, SectorAdded, SectorReset, DailyRollover, QuotaChanged, LeakThresholdChanged, DayOffsetChanged, DayAdvanced, ReporterAdded/Removed, OwnershipTransferred
- **Errors:** NotOwner, ZeroAddress, ZeroSectorId, SectorAlreadyExists, SectorUnknown, QuotaMustBePositive, ThresholdMustBePositive, DayOffsetTooLarge, DayLengthMustBePositive, AlreadyReporter, NotAReporter, ReporterSectorMismatch, RolloverNotDue

## Contract: WaterTelemetryLog [WaterTelemetryLog.sol]

- **Purpose:** Latest snapshot per sector; history via events
- **State:** `registry`, `minIntervalSeconds`, `latestSnapshot`, `snapshotCount`
- **`recordSnapshot`:** reporter-bound; `TooSoon` if within min interval; flows capped `> 50000` reject (`FlowOutOfRange` ≈ 500 L/min ×100)
- **`setMinInterval`:** registry owner only
- **Event:** `SnapshotRecorded(sectorId, upstream, downstream, deltaQ, dailyVolumeUsed, timestamp)`

## StateHashAnchor

- NOT FOUND IN REPO **[REMOVED/NO LONGER PRESENT]**

## On-chain vs off-chain

- On-chain: sector registry state, close cause, quotas, alerts as events, latest snapshot + SnapshotRecorded events
- Off-chain: raw MQTT streams, aggregator EMA/window, UI session JWT, local state files

## Tests

- `hydro-contracts/test/registry.test.js` — ~26 `it(` cases [count]
- `hydro-contracts/test/telemetry.test.js` — ~5 `it(` cases [count]
- Run: `npm test` in hydro-contracts [package.json]
- Coverage report / gas report artifacts: NOT FOUND IN REPO (no coverage files located)
- Middleware automated tests: placeholder only (`npm test` echoes error) [middleware/package.json]

## Deployment scripts

- `scripts/deploy.js`, admin scripts: `add-reporter`, `set-quota`, `reset-sector`, `advance-day`, `set-min-interval`, `read-sector`, `read-history`, `check-rollover`, `make-wallets` [hydro-contracts/scripts/]

---

# 7. Frontend / user interfaces

- **Framework:** React 18 + Vite 5 + React Router 6 + TanStack Query + Zustand + ethers v6 + uPlot + Tailwind [apps/web/package.json]
- **Not Next.js** [package.json]

## Routes [router.tsx]

| Path | Page | Role gate |
| --- | --- | --- |
| `/` | OverviewPage | overview |
| `/flow` | FlowPage | flow |
| `/alerts` | AlertsPage | alerts |
| `/quotas` | QuotasPage | quotas |
| `/ledger` | LedgerPage | ledger |
| `/valves` | ValvesPage | valves (admin) |
| `/reports` | ReportsPage | reports |
| `/admin` | AdminPage | admin |
| `*` | Navigate to `/` | — |
| `/public` | NOT FOUND | — |

## Roles [roles.ts]

- `citizen`: overview/flow/alerts/quotas/ledger/reports views; no valves/admin; no isolate/ack permissions
- `admin`: all views + isolate/override + ack + admin configure
- **`operator`:** NOT in `ROLES` **[REMOVED/NO LONGER PRESENT]** vs older README wording

## Auth / wallet

- Connect MetaMask → `relayLogin` SIWE → JWT in sessionStorage [relay.ts], [session.ts] **[IMPLEMENTED]**
- Role from relay (`owner` or on-chain reporter) [relay `resolveRole`]
- `VITE_ADMIN_ADDRESSES` still in `.env.example` and `wallet.ts` allowlist helpers exist, but connect path uses relay session [wallet.ts], [session.ts] **[PARTIAL]** leftover allowlist
- Default role before login: `citizen` [session.ts]

## Page behaviors (summary)

- **Overview:** KPIs, topology, unacked alerts + Acknowledge, live chart [OverviewPage.tsx]
- **Flow:** live flow focused page [FlowPage.tsx]
- **Alerts:** single alerts list; Isolate/Open for local sector; Details modal [AlertsPage.tsx]
- **Quotas:** quota bars/usage [QuotasPage.tsx]
- **Ledger:** snapshots/events + VerifyModal (registry read; “no Merkle batches”) [LedgerPage.tsx], [VerifyModal.tsx]
- **Valves:** sector valve status; open/close via relay actions [ValvesPage.tsx]
- **Reports:** CSV download [ReportsPage.tsx]
- **Admin:** read-only chain config display [AdminPage.tsx] (writes via Laptop A CLIs, not UI)

## Data sources

- Besu via ethers [chain.ts]; MQTT via bridge WS [bridge.ts]/liveStore.ts]
- Valve actions: `relayValveAction` [hooks.ts]

## Charts / widgets

- LiveFlowChart (uPlot), KpiStrip, TopologyMap, QuotaBars, EventsFeed, AlertsPanel [features/overview/]

## Responsive / a11y / i18n

- Tailwind responsive classes present (e.g. ScenarioSwitcher `lg:inline`) [ScenarioSwitcher.tsx]
- `i18n.ts` small string map exists [i18n.ts] **[PARTIAL]**
- Full a11y audit: NOT FOUND IN REPO

---

# 8. Security features actually implemented

| Feature | Status | Evidence |
| --- | --- | --- |
| SIWE + JWT session | **[IMPLEMENTED]** | relay `/auth/*`, session.ts |
| Admin role from chain reporters + OWNER_ADDRESS | **[IMPLEMENTED]** | relay `resolveRole` |
| HMAC valve envelopes + replay/staleness checks | **[IMPLEMENTED]** | valve-gateway `verifyEnvelope` |
| `/valve` rate limit 10/min | **[IMPLEMENTED]** | relay valveLimiter |
| CORS allowlist origins | **[IMPLEMENTED]** | relay cors |
| Close-first local lock independent of chain | **[IMPLEMENTED]** | aggregator triggerBreach |
| Secrets gitignore (`.env`, `.local-secrets.json`) | **[IMPLEMENTED]** | .gitignore |
| Auto local secrets for JWT/HMAC placeholders | **[IMPLEMENTED]** | scripts/localSecrets.js |
| Device ECDSA / MQTT TLS mandatory | NOT FOUND / **[PARTIAL]** | no firmware; broker optional LAN auth |
| UI RBAC only for nav/actions (not server for page data) | **[PARTIAL]** | roles.ts; chain reads are public RPC |
| Attack simulation scripts | NOT FOUND IN REPO | — |
| Known gaps | Bridge still accepts unauthenticated `mqtt.publish`; UI allowlist helpers unused for login; gasless private chain | bridge/src/index.js, wallet.ts |

---

# 9. Data model

## Entities

| Entity | Fields (abbrev.) | Location |
| --- | --- | --- |
| SectorState (Solidity) | flows×100, volume, quota, isValveClosed, lastUpdated | chain registry |
| closeCause | 0/1/2 | chain |
| Snapshot | flows, volume, timestamp | chain telemetry |
| Aggregator state | locked, sensors/EMA, dailyVolumeUsed, pendingBreach, dayIndex, … | `STATE_DIR` JSON + memory |
| MQTT flow | `node_id`, `flow_rate` | broker |
| MQTT valve | `command`, `reason?` | broker |
| Command envelope | sector, command, nonce, issuedAt, requestedBy, sig | MQTT `valves/.../command` |
| RelaySession | token, role, sector, address, expiresAt | browser sessionStorage |
| DashboardSnapshot | kpis, sectors, alerts, events, snapshots, flowSeries, chain | frontend memory/liveStore |
| Alert (UI) | id, title, severity, status, sectorId, reason, measuredDeltaQ, … | derived from chain events in chain.ts |

## Retention / privacy / backup

- Chain event history is ledger-native; snapshot “history lives in events” [WaterTelemetryLog.sol comment]
- Explicit DB retention/backup scripts: NOT FOUND IN REPO
- `.env` / keys must stay local [.gitignore], [frontend/README.md]

---

# 10. Configuration and constants

| Name | Default / deployed value | File | Meaning |
| --- | --- | --- | --- |
| CHAIN_ID | 1338 | genesis, hardhat, .env.example | Private Besu id |
| leakThreshold (chain) | 500 (5.0 L/min) | WaterQuotaRegistry.sol | On-chain ΔQ close |
| LEAK_THRESHOLD | 5 | aggregator loadConfig | Local ε L/min |
| DAILY_QUOTA_LIMIT | 5000 | aggregator / deploy example | Litres / demo day |
| DAY_LENGTH_SECONDS | 600 | deployments/besu.json | Demo “day” seconds |
| MIN_SNAPSHOT_INTERVAL_SECONDS | 210 | deployments/besu.json | Telemetry floor |
| SNAPSHOT_INTERVAL_MIN | 4 | aggregator | Local snapshot cadence |
| EVAL_INTERVAL_SEC | 2 | aggregator | Evaluate tick |
| BREACH_CONSECUTIVE | 2 | aggregator | Leak persistence ticks |
| STALE_AFTER_SEC | 10 | aggregator | Sensor stale / dt cap |
| CHAIN_POLL_SEC | 30 | aggregator | Chain sync poll |
| CHAIN_POLL_MS (UI) | 1000 | liveStore.ts | UI Besu poll |
| CHART_SAMPLE_MS | 1000 | liveStore.ts | Chart sample |
| ALPHA | 0.7 | aggregator.js | EMA weight |
| CHAIN_SCALE | 100 | constants.ts / scale() | ×100 encoding |
| MQTT topics | sensor/flow, actuation/valve | constants.ts | Telemetry/actuation |
| BRIDGE_PORT | 8787 | bridge | WS port |
| RELAY PORT | 4000 | relay .env.example | Auth API |
| JWT_TTL_SECONDS | 900 | relay .env.example | Session TTL |
| MAX_COMMAND_AGE_SECONDS | 60 | valve-gateway .env.example | Envelope freshness |
| valve rate limit | 10 / 60s | relay | POST /valve |
| SNAPSHOT_GAS_LIMIT | 500000 | aggregator.js | Telemetry tx gas cap |
| Rollover gasLimit | 300000 | aggregator.js | rolloverQuotaDay tx |
| Flow accept range | `0 <= flow_rate < 500` | aggregator.js | Invalid readings dropped |
| Registry/Telemetry addresses | see §6 | deployments/besu.json | Contracts |
| owner-reset SECTOR_B_BROKER | default `mqtt://100.107.111.92:1883` (code default; laptop-specific) | owner-reset.js | Remote B broker |
| owner-reset SECTOR_C_BROKER | default `mqtt://100.125.122.118:1883` (code default; laptop-specific) | owner-reset.js | Remote C broker |

---

# 11. Non-functional evidence

| Topic | Evidence | Source |
| --- | --- | --- |
| Block time | 2s QBFT period | genesis.json |
| UI refresh | chain poll 1s; chart 1s | liveStore.ts |
| Eval cadence | 2s | aggregator |
| Snapshot | ~4 min aggregator; min 210s contract | aggregator, deployments |
| Gas price | 0 | hardhat/docker/README |
| Node engine (frontend) | `>=20` | frontend/package.json |
| CI Node | 20 | ci.yml |
| Reliability | MQTT reconnect logs; aggregator state restore; breach queue; gateway nonce prune | aggregator, bridge, gateway |
| Maintainability | pnpm workspace, eslint/prettier, vitest, Hardhat tests, READMEs, CI | frontend/, hydro-contracts/, .github |
| Measured latency benchmarks / throughput reports | NOT FOUND IN REPO | — |

---

# 12. Use cases and user flows observable in the code

1. **Citizen browse dashboard** — Actor: anyone. Trigger: open site. Steps: hydrate role citizen → poll chain/MQTT → view allowed pages. Success: read-only KPIs/alerts. Fail: RPC down shows unreachable. Files: session.ts, liveStore.ts, roles.ts.
2. **Admin login (SIWE)** — Actor: owner/reporter wallet. Trigger: Connect Wallet. Steps: eth_requestAccounts → nonce → personal_sign → `/auth/login` → JWT → role admin. Fail: bad checksum/domain → login failed. Files: relay.ts, relay/src/index.js, session.ts.
3. **Acknowledge alert (Overview)** — Actor: admin. Trigger: Acknowledge. Steps: store id in `acknowledgedAlertIds` (client-only hide). Files: session.ts, OverviewPage.tsx. Note: does not clear chain alert.
4. **Isolate / CLOSE** — Actor: admin. Trigger: Isolate. Steps: POST `/valve` CLOSE → gateway → `actuation/valve` → aggregator `triggerBreach` → MQTT close + chain update. Files: hooks.ts, relay, gateway, aggregator.
5. **Open valve request** — Actor: admin. Trigger: Open. Steps: POST OPEN → MQTT OPEN → aggregator keeps lock until chain open; owner-reset may `resetSector`. Files: aggregator onValveMessage, owner-reset.js.
6. **Auto leak close** — Actor: system. Trigger: ΔQ>ε for N ticks. Steps: triggerBreach ANOMALY_DETECTED. Files: evaluate/triggerBreach.
7. **Auto quota close** — Actor: system. Trigger: volume>quota. Steps: triggerBreach QUOTA_EXCEEDED; rollover may reopen. Files: evaluate, rolloverQuotaDay.
8. **Verify on-chain** — Actor: user with ledger access. Trigger: Verify modal. Steps: read sectorRegistry; show message; explicitly no Merkle. Files: VerifyModal.tsx, chain.ts.
9. **Export report** — Actor: citizen/admin with reports. Trigger: Download CSV. Steps: build CSV blob from snapshot. Files: ReportsPage.tsx.
10. **Admin config change** — Actor: owner via CLI on Laptop A (not dashboard write). Scripts set-quota/reset-sector/etc. Files: hydro-contracts/scripts/admin/*, AdminPage note.

---

# 13. Existing documentation and assets

| Asset | Contents |
| --- | --- |
| README.md | Architecture, facts table, MQTT, ops, limitations (incl. Merkle demo note) |
| Instructions.md | Laptop B/C setup runbook |
| frontend/README.md | Dashboard start + wallet auth A/B/C replication |
| frontend/API_CONTRACT.md | Channels, payloads, addresses, no Merkle, live-only |
| blockchain/README.md | Besu setup |
| broker/README.md | Mosquitto, topics, ESP32 optional |
| middleware/README.md | Aggregator behavior, dry-run, owner-reset |
| hydro-contracts/README.md | Contracts ops |
| simulation/README.md | Node-RED sim |
| frontend/apps/bridge/README.md | Bridge notes |
| frontend/apps/api/README.md | Stub note (mentions mocks path that is absent) |
| No Postman collections / wiring diagrams / screenshots folders found | NOT FOUND IN REPO (beyond README diagrams as ASCII) |

Requirement-like statements copied from docs include close-first golden rule and “No Merkle roots in this backend” [README.md], [API_CONTRACT.md].

---

# 14. Testing status

| Suite | Framework | Coverage | How to run |
| --- | --- | --- | --- |
| hydro-contracts | Hardhat | ~31 `it(` across registry+telemetry | `npm test` in hydro-contracts |
| frontend web/shared | Vitest | roles, merkle demo, format, StatusGlyph, Sidebar | `pnpm test` in frontend |
| middleware | none | placeholder script | — |
| relay/gateway | none in package.json | NOT FOUND | — |
| CI | GitHub Actions frontend only | format/lint/typecheck/test/build | [.github/workflows/ci.yml] |
| Last known CI logs in repo | NOT FOUND IN REPO | — |

---

# 15. Business rules found in code

| ID | Rule | Enforcing location |
| --- | --- | --- |
| BR-01 | Close valve locally before / without waiting for chain write | aggregator `triggerBreach` |
| BR-02 | Leak if ΔQ > ε for BREACH_CONSECUTIVE eval ticks | aggregator `evaluate` |
| BR-03 | Quota breach if dailyVolumeUsed > quota | aggregator `evaluate` |
| BR-04 | On-chain close if computedΔQ > leakThreshold or volume > quota | WaterQuotaRegistry.updateSectorState |
| BR-05 | Quota day rollover reopens only quota closes (cause 2), not leaks | rolloverQuotaDay |
| BR-06 | Only owner can resetSector / addReporter / set quotas | onlyOwner modifiers |
| BR-07 | Only bound reporter can updateSectorState / recordSnapshot | reporterSector checks |
| BR-08 | Manual OPEN does not unlock until chain shows open | aggregator onValveMessage |
| BR-09 | Inbound CLOSE_VALVE triggers real lock+chain path | aggregator onValveMessage |
| BR-10 | UI Isolate/Open requires admin JWT | relay `/valve` |
| BR-11 | Citizen cannot access valves/admin routes | roles.ts + RequireRole |
| BR-12 | Flows/volumes on chain are ×100 integers | scale()/contracts |
| BR-13 | Snapshot min interval enforced on-chain | WaterTelemetryLog TooSoon |
| BR-14 | Acknowledge hides alert in UI only | session acknowledgedAlertIds |

---

# 16. Known limitations, TODOs, FIXMEs

| Item | Path / note |
| --- | --- |
| Merkle demo not keccak / not used by backend or VerifyModal | merkle.ts, VerifyModal.tsx, API_CONTRACT.md |
| apps/api stub; README still mentions `apps/web/src/mocks` which is absent | frontend/apps/api/README.md |
| Root README still describes operator role / Connect wallet stub in places — **stale vs current SIWE admin** | README.md §11 vs roles.ts/session.ts **[INCONSISTENCY]** |
| No middleware unit tests | middleware/package.json |
| ESP32 firmware not in repo | broker/README optional only |
| Bridge `mqtt.publish` remains open without JWT; UI valve path uses relay HTTP (`publishValve` has no web callers) | bridge/src/index.js, bridge.ts, hooks.ts |
| Manual CLOSE chain write may race if RPC down (`chainLogged` false) | aggregator design |
| Permissions declared but unused in web UI: `view:alerts:full`, `action:valve:override`, `action:report:generate`, `action:admin:configure` | roles.ts vs apps/web grep |
| `useCitizenDashboard` / `getLiveCitizenSnapshot` exist but no page imports the hook | hooks.ts, liveStore.ts |
| `VITE_API_URL`, `VITE_WS_URL`, `VITE_CONTRACT_ADDRESS` typed in `vite-env.d.ts` but absent from `.env.example` and unused | vite-env.d.ts, .env.example |
| Aggregator drops flow if `flow_rate < 0` or `>= 500` | aggregator.js onFlowMessage |
| Snapshot gasLimit 500000; rollover gasLimit 300000; breach retries with backoff | aggregator.js |
| TODO/FIXME comment sweep: few explicit TODO markers; README limitations list is primary | grep TODO |

---

# 17. Inconsistencies between code and original proposal / docs

| Topic | Proposal / older docs | Current code |
| --- | --- | --- |
| Framework | Next.js | Vite React |
| Chain | Hardhat-centric private EVM | Besu QBFT 1338 (+ Hardhat tooling) |
| Contracts | StateHashAnchor + WaterQuotaRegistry | WaterQuotaRegistry + WaterTelemetryLog (no StateHashAnchor) |
| DB | InfluxDB | None (files + chain) |
| Merkle | Anchored batches | Not in backend; FNV demo only |
| Device auth | ECDSA telemetry | Unsigned JSON MQTT from sim |
| Roles | operator/admin/citizen | citizen/admin only |
| README operator + wallet stub | Still present in README.md narrative | SIWE relay admin implemented |
| api README mocks path | cites `apps/web/src/mocks` | folder absent; liveStore live-only |
| Pressure / blockage | in some proposal scopes | Not implemented |
| Manual `OPEN_VALVE` unlock | middleware/README says clears lock locally | Code keeps lock until chain shows OPEN [aggregator.js onValveMessage] |
| Mosquitto bind | broker/README documents `127.0.0.1:1883` as shipped default | On-disk `broker/mosquitto.conf` (gitignored name) may bind `0.0.0.0:1883` anonymous — verify per laptop |
| `simulation/flows.json` sector | README / `make-sector-flows.js` describe as Sector_B | File content uses **Sector_C** injectors [flows.json] |
| Auth for telemetry | API_CONTRACT: no REST for dashboard data | True for telemetry; **relay REST** used for SIWE + `/valve` |

---

# 18. Questions for the team

1. Which ESP32 + YF-S201 hardware (if any) will be used for the final FYP demo, and is firmware stored elsewhere?
2. Is MQTT/TLS required for the graded deployment, or is localhost/Tailscale plaintext MQTT accepted?
3. Is InfluxDB formally dropped from scope (supervisor-approved)?
4. Is StateHashAnchor / Merkle anchoring formally dropped?
5. Should stale README sections (operator role, wallet stub, mocks, OPEN_VALVE unlock wording, flows.json Sector_B label) be updated before SRS freeze?
6. Are `VITE_ADMIN_ADDRESSES` still required after relay SIWE, or should they be removed?
7. Target non-functional numbers (max detection latency, gas budget, concurrent users) for SRS acceptance criteria?
8. Who owns each module (firmware, middleware, contracts, frontend, relay) for chapter authorship?
9. Deployment environment for evaluation day (three Tailscale laptops only, or cloud)?
10. Should citizen UX stay as reduced-nav same app, or a dedicated `/public` page?
11. Is pressure sensing / blockage detection still desired later, or permanently out of scope?
12. Confirm reporter addresses for Sector_A and Sector_B for docs (C is in frontend .env.example).
13. Any security test / attack demo required for Cyber Security FYP grading?
14. Confirm whether bridge direct `mqtt.publish` should be disabled now that relay exists.
15. Coverage/gas report expectations for contract chapter?
16. Confirm canonical Mosquitto bind for evaluation (`127.0.0.1` vs `0.0.0.0`) and whether OPTIONAL ESP32 `:1884` will be enabled.
17. Should unused permission strings / unused citizen snapshot hook be cleaned or documented as reserved?

---

## Completeness checklist

| Section | Status |
| --- | --- |
| 0. Project identity | COMPLETE |
| 1. What changed since original proposal | COMPLETE |
| 2. System purpose and current scope | COMPLETE |
| 3. Architecture | COMPLETE |
| 4. Hardware and firmware | PARTIAL (no firmware sources; sim + optional ESP32 docs only) |
| 5. Middleware / backend | COMPLETE |
| 6. Blockchain and smart contracts | COMPLETE |
| 7. Frontend / user interfaces | COMPLETE |
| 8. Security features | COMPLETE |
| 9. Data model | COMPLETE |
| 10. Configuration and constants | COMPLETE |
| 11. Non-functional evidence | PARTIAL (few measured bench numbers in-repo) |
| 12. Use cases and user flows | COMPLETE |
| 13. Existing documentation and assets | COMPLETE |
| 14. Testing status | PARTIAL (no stored last-run logs/coverage artifacts) |
| 15. Business rules | COMPLETE |
| 16. Known limitations / TODOs | COMPLETE |
| 17. Inconsistencies | COMPLETE |
| 18. Questions for the team | COMPLETE |
