# HydroLedger

HydroLedger monitors a small water-distribution network, shuts a sector's valve the moment it sees a **leak** or a **quota overrun**, and keeps a **tamper-evident audit trail** of everything that happened on a private **Hyperledger Besu** blockchain.

This file is the single document you need to understand how the whole project works and how it is implemented. It is written for human developers and for LLMs that are handed this repository cold. Everything here was checked against the source code in this repository.

- Step-by-step setup of a laptop (B or C): [`Instructions.md`](./Instructions.md).
- Day-to-day start: `.\start-project.ps1` from the repo root (section 13).
- Per-folder details: `blockchain/`, `broker/`, `middleware/`, `simulation/`, `hydro-contracts/`, `frontend/` each have a README (index in section 13).

---

## Contents

1. [The idea in one minute](#1-the-idea-in-one-minute)
2. [Facts at a glance](#2-facts-at-a-glance)
3. [Architecture](#3-architecture)
4. [Repository map](#4-repository-map)
5. [Deployment topology](#5-deployment-topology-who-runs-what)
6. [End-to-end flows](#6-end-to-end-flows)
7. [Blockchain layer](#7-blockchain-layer-besu)
8. [Smart contracts](#8-smart-contracts)
9. [The aggregator (edge service)](#9-the-aggregator-edge-service)
10. [MQTT, simulation and the owner-reset watcher](#10-mqtt-simulation-and-the-owner-reset-watcher)
11. [Frontend dashboard](#11-frontend-dashboard)
12. [Configuration reference](#12-configuration-reference)
13. [Operating the system](#13-operating-the-system)
14. [Design decisions and invariants](#14-design-decisions-and-invariants)
15. [Known limitations and gotchas](#15-known-limitations-and-gotchas-current-state)
16. [How to extend it](#16-how-to-extend-it)
17. [Glossary](#17-glossary)

---

## 1. The idea in one minute

The network has one **upstream** inlet (`Upstream_Master`) feeding three **sectors** (`Sector_A`, `Sector_B`, `Sector_C`). Per sector there is an upstream flow sensor and one or more downstream (outlet) flow sensors.

1. Sensors publish flow readings (litres per minute) over **MQTT**.
2. An **aggregator** (Node.js, one per laptop, one laptop = one sector) smooths the readings and does two checks:
   * **Leak check (mass balance):** `ΔQ = upstream − Σ downstream`. If `ΔQ` stays above the leak threshold, water is escaping.
   * **Quota check:** the litres that passed through the sector today versus the sector's daily quota.
3. On a confirmed breach the aggregator **publishes `CLOSE_VALVE` on MQTT first**, and only afterwards writes the incident to the **WaterQuotaRegistry** smart contract on the private chain.
4. Every 2 minutes it writes a window **average** snapshot and a separate **last-tick reading** to the **WaterTelemetryLog** contract (charts use the readings). Once per quota "day" (10 minutes in the demo) it rolls the quota day over on-chain.
5. Reopening after a leak is a deliberate human act: the contract **owner** resets the sector on-chain, and the aggregator then reopens the valve.
6. A **React dashboard** reads the chain (every second) and the local MQTT stream to show live state, alerts, quotas and the ledger.

> **Golden rule: closing a valve never waits for the blockchain. Reopening does.**
> A slow, halted or unreachable chain can never delay protection, and a valve can never be reopened without the chain agreeing.

Everything runs on three laptops connected by **Tailscale**. Gas is free, so wallets are never funded. Sensors are currently simulated with **Node-RED**; real ESP32 devices are supported by the design (see section 10).

---

## 2. Facts at a glance

| Topic | Value |
| --- | --- |
| Chain | Hyperledger Besu private network, **QBFT** consensus, **chain ID 1338**, 4 validators, 2 s block period, hourly empty blocks, zero gas price |
| EVM | `london` (no PUSH0). Solidity `0.8.24`, optimizer on (200 runs), no OpenZeppelin |
| Contracts | `WaterQuotaRegistry` (state, alerts, quotas, roles) and `WaterTelemetryLog` (window averages + point readings) |
| Deployed addresses (current) | Registry `0xADc48A06940CB4F9066d66891170BE573b47453B`, Telemetry `0x9Ce5460C7A51548757a0A42BCCd19c998C27188B` (source of truth: `hydro-contracts/deployments/besu.json`; they change on redeploy) |
| Sectors | `Sector_A`, `Sector_B`, `Sector_C`; on-chain id is `ethers.encodeBytes32String("Sector_B")` |
| Scaling | Every flow and volume on-chain is an integer **×100**: `5.0 L/min = 500`, `5000 L = 500000` |
| Leak threshold | `5.0 L/min` (`leakThreshold = 500` on-chain), compared with strictly greater than |
| Daily quota | `5000 L` per sector (set on-chain at deploy) |
| Quota "day" | `600 s` (a new day every 10 minutes, wall-clock aligned), fixed at deploy |
| Snapshot cadence | aggregator every 2 min (average + last reading); contract minimum gap between averages 100 s |
| MQTT topics | `sensor/flow` (readings in), `actuation/valve` (valve commands) |
| MQTT reasons | `ANOMALY_DETECTED` (leak), `QUOTA_EXCEEDED`, `OWNER_RESET`, `DAILY_ROLLOVER` |
| Languages / runtimes | Node.js (aggregator, scripts; v18+ backend, v20+ frontend), Solidity, TypeScript/React (frontend) |
| Tooling | Docker Desktop (Besu), Tailscale, Mosquitto 2.x, Node-RED, Hardhat 2.29 (laptop A only), pnpm 9 (frontend) |
| Host OS assumed by the docs | Windows + PowerShell (all commands in the READMEs are PowerShell) |

---

## 3. Architecture

Each laptop is a self-contained **sector station**. Only the blockchain (and the dashboard's chain reads) cross laptops.

```text
        LAPTOP X  (one sector: Sector_X)                         other laptops
 +-----------------------------------------------------+
 |                                                     |
 |  Node-RED sim  (or ESP32)                           |
 |   Upstream_Master + Sector_X readings               |
 |        |  sensor/flow                               |
 |        v                                            |
 |  +------------------+   sensor/flow, actuation/valve|
 |  | Mosquitto :1883  |<------------------+           |
 |  +------------------+                   |           |
 |        |   ^                            |           |
 |        |   | CLOSE_VALVE / OPEN_VALVE   |           |
 |        v   | + zero-flow messages       |           |
 |  +-----------------------+    +----------------+    |
 |  | aggregator.js         |    | frontend bridge|    |
 |  | filter, EMA, ΔQ,      |    | MQTT <-> WS    |    |
 |  | quota, close-first,   |    | ws://:8787     |    |
 |  | serial chain writer   |    +-------+--------+    |
 |  +-----------+-----------+            |             |
 |              | JSON-RPC (this laptop's node)        |
 |              v                        v             |
 |  +-----------------------+    +----------------+    |
 |  | Besu node (Docker)    |<---| React dashboard|    |
 |  | RPC 127.0.0.1:8545    |    | :5173 reads the|    |
 |  +-----------+-----------+    | chain every 1 s|    |
 +--------------|----------------+----------------+----+
                |  P2P 30303 over Tailscale (QBFT)
                v
   +---------------------------------------------------------+
   | 4 validators: hydro-node1 + hydro-node2 (Laptop A),     |
   | hydro-node3 (Laptop B), hydro-node4 (Laptop C)          |
   | WaterQuotaRegistry + WaterTelemetryLog live here        |
   +---------------------------------------------------------+

 Laptop A additionally runs: Hardhat (deploy + owner admin scripts) and
 owner-reset.js (subscribes to the brokers of A, B and C and calls resetSector
 as the contract owner when someone presses "open valve").
```

Layers and responsibilities:

| Layer | Component | Responsibility |
| --- | --- | --- |
| Sensing | Node-RED flows (or ESP32) | Produce `sensor/flow` readings, provide demo buttons |
| Messaging | Mosquitto (one per laptop) | Carry readings and valve commands |
| Decision + actuation | `middleware/aggregator.js` | Detect leaks/quota breaches, close the valve, write the audit record |
| Ledger | Besu + two contracts | Immutable audit trail, quotas, roles, day clock |
| Administration | `hydro-contracts/scripts/*` and `middleware/owner-reset.js` | Deploy, set quotas, reset sectors, advance the day, read history |
| Presentation | `frontend/` (React + bridge) | Live dashboard, alerts, quotas, ledger verification, citizen view |
| Sign-in and valve commands | `relay/` and `valve-gateway/` | MetaMask sign-in, then signed valve commands onto this laptop's broker |

---

## 4. Repository map

```text
HydroLedger/
├── README.md                  <- this file (system overview)
├── Instructions.md            <- Laptop B/C setup runbook
├── start-project.ps1          <- starts Besu (if down), broker, Node-RED, aggregator, relay, valve-gateway, dashboard
├── .local-secrets.json        <- per-laptop JWT and valve HMAC secrets (gitignored, created on first relay start)
├── .gitignore                 <- ignores node_modules, .env, wallets.local.json, node keys, state/, artifacts/,
│                                 cache/, mosquitto.conf, frontend build output, .local-secrets.json
│
├── blockchain/                <- the Besu network
│   ├── besu-net/              genesis.json, qbftConfigFile.json, node1..node4/key (validator keys, secret),
│   │                          static/static-nodes-N.json (peer lists)
│   ├── besu-setup/            docker-compose.yml, .env (this laptop's active settings), envs/A|B|C.env
│   ├── chain-client/          chain.js (status / send / read), print_chain.js (dump all blocks)
│   ├── set-ips.js             one-time Tailscale IP placeholder filler (see section 15)
│   └── README.md
│
├── hydro-contracts/           <- Hardhat project, used on laptop A only
│   ├── contracts/             WaterQuotaRegistry.sol, WaterTelemetryLog.sol
│   ├── test/                  registry.test.js (26), telemetry.test.js (6)
│   ├── scripts/               deploy.js, make-wallets.js, admin/*.js (owner + read-only tools)
│   ├── deployments/besu.json  addresses + sector ids written by deploy.js (no secrets)
│   ├── hardhat.config.js, .env.example, .env (secret), wallets.local.json (secret)
│   └── README.md
│
├── middleware/                <- the edge services (Node.js)
│   ├── aggregator.js          the main service, one per laptop
│   ├── owner-reset.js         laptop A only: owner-side reset watcher
│   ├── diagnose-snapshot.js   read-only debugging aid for snapshot failures
│   ├── .env (secret), state/  per-laptop config and runtime state file
│   └── README.md
│
├── broker/                    <- Mosquitto config
│   ├── mosquitto.conf
│   └── README.md
│
├── simulation/                <- Node-RED sensor simulation
│   ├── flows.json, flows.sector-a.json, flows.sector-c.json, make-sector-flows.js
│   └── README.md
│
├── relay/                     <- sign-in (SIWE) and signed valve commands; also the Ledger chain-query API
│   └── src/index.js           listens on http://127.0.0.1:4000
│
├── valve-gateway/             <- checks a signed valve command, then publishes actuation/valve locally
│   └── src/index.js
│
└── frontend/                  <- pnpm workspace: dashboard
    ├── apps/web/              React 18 + Vite + Tailwind dashboard (port 5173)
    ├── apps/bridge/           MQTT <-> WebSocket bridge (port 8787)
    ├── apps/api/              empty stub (not used)
    ├── packages/shared/       types, constants, roles/permissions, ×100 helpers
    ├── packages/contracts/    empty stub (not used)
    ├── API_CONTRACT.md        the integration contract (channels, payloads, addresses)
    └── README.md
```

Secrets that must never be committed or shared: `middleware/.env` (reporter key), `hydro-contracts/.env` (owner key), `hydro-contracts/wallets.local.json` (all four keys), `blockchain/besu-net/node*/key` (validator keys), `frontend/.env`, `relay/.env`, `valve-gateway/.env`, and `.local-secrets.json` (this laptop's JWT and valve HMAC secrets).

---

## 5. Deployment topology: who runs what

| | Laptop A | Laptop B | Laptop C |
| --- | --- | --- | --- |
| Role | Host, contract **owner**, bootnode | Sector laptop | Sector laptop |
| Sector | `Sector_A` | `Sector_B` | `Sector_C` |
| Besu containers | `hydro-node1` (bootnode, validator) and `hydro-node2` | `hydro-node3` | `hydro-node4` |
| Host RPC port(s) | 8545 (node1), **8546 (node2)** | 8545 | 8545 |
| P2P port(s) | 30303 (node1), 30304 (node2) | 30303 | 30303 |
| Tailscale IP (current) | `100.73.180.43` | `100.107.111.92` | `100.125.122.118` |
| Env file for `besu-setup/.env` | `envs/A.env` | `envs/B.env` | `envs/C.env` |
| Aggregator `RPC_URL` | `http://127.0.0.1:8546` (node2) | `http://127.0.0.1:8545` | `http://127.0.0.1:8545` |
| Reporter wallet | `reporterA` | `reporterB` | `reporterC` |
| Node-RED flow | `flows.sector-a.json` | needs a `Sector_B` flow (see section 15) | `flows.sector-c.json` |
| Extra on this laptop | Hardhat, `owner-reset.js`, owner key | read-only scripts | read-only scripts |

Rules that follow from this table:

* **`hydro-node1` is a validator and bootnode only. No sector and no aggregator uses it.** Sector_A uses node2 so that node1 can be restarted or inspected without touching a sector.
* Each aggregator talks **only to the Besu node on its own laptop**. Besu RPC is bound to `127.0.0.1` on the host, so nothing remote can use it.
* QBFT with 4 validators needs **3 of 4 online** to produce blocks. Laptop A hosts two validators, so if Laptop A is down the chain halts.
* Start order: Laptop A's nodes first, then B and C (they sync the missing blocks automatically).

---

## 6. End-to-end flows

### 6.1 Normal telemetry

1. A sensor publishes `{"node_id":"Sector_B","flow_rate":20.0}` and `Upstream_Master` publishes its own reading to `sensor/flow` (Node-RED repeats both every 2 s).
2. The aggregator validates and smooths each reading (EMA) and integrates **volume** from the upstream reading over real elapsed time.
3. Every 2 s (`EVAL_INTERVAL_SEC`) it evaluates: `[TELEMETRY] Upstream=20.00 | Total Downstream=20.00 | DeltaQ=0.00 | Volume Used=... L`.
4. Every 2 min it sends a window average (`recordSnapshot`) and the window's last tick (`recordReading`) to `WaterTelemetryLog`.

### 6.2 Leak

1. A downstream reading drops (burst demo: `2.0` instead of `20.0`), so `ΔQ` rises above `5.0 L/min`.
2. The leak must hold for `BREACH_CONSECUTIVE = 2` consecutive ticks (about 4 s) and every sensor must be fresh.
3. The aggregator **locks the sector, publishes `{"command":"CLOSE_VALVE","reason":"ANOMALY_DETECTED"}`**, forces all sensor values to 0, publishes zero flows on `sensor/flow`, persists its state, then **queues** the chain write.
4. The chain write calls `updateSectorState(...)`. The contract recomputes `ΔQ`, sees it above the threshold, sets `isValveClosed = true`, `closeCause = 1` and emits `SectorAlert(sector, "ANOMALY_DETECTED", ts)`. The write is retried until confirmed (5 s doubling to 60 s), however long the chain is down.
5. The valve stays closed until the owner resets it (6.6). A new quota day does **not** reopen a leak closure.

### 6.3 Quota breach

1. `dailyVolumeUsed > quota` (quota read from the chain, default 5000 L).
2. No debounce. Same sequence as 6.2 with reason `QUOTA_EXCEEDED`, `closeCause = 2`. Leak takes precedence if both are true.
3. The next successful daily rollover reopens a quota closure automatically (`OPEN_VALVE` with reason `DAILY_ROLLOVER`).

Demo: the owner runs `node scripts/admin/set-quota.js Sector_B 50`; within about 30 s the aggregator logs `[CHAIN] dailyQuotaLimit ... -> 50`, and at 20 L/min the breach follows after about 150 s.

### 6.4 Daily rollover (every 10 minutes)

`todayIndex = floor((now + dayOffsetSeconds) / dayLengthSeconds) + manualDayShift` (same formula as the contract's `currentDay()`, with all three values read from the chain).

1. When the index grows, local volume and the snapshot window reset immediately (`[DAY] Rolled local volume to day N`).
2. The aggregator queues a rollover: it first **reads the sector's `quotaDay` from the chain**. If that already reached the target, nothing is sent (`Rollover already done`). Otherwise it calls `rolloverQuotaDay(sectorId)` (fixed gas limit 300000).
3. If the chain refuses because its clock has not reached the new day yet (a few seconds of skew), it retries every 15 s and stops as soon as the stored day catches up; RPC failures retry every 60 s.
4. After the rollover is confirmed or found done, a **quota** lock is released with `OPEN_VALVE` (`DAILY_ROLLOVER`). A leak lock stays.

The owner can force a new day immediately with `npm run advance-day` (calls `advanceDay()` and then `rolloverQuotaDay` per sector); the aggregators notice and send nothing extra.

### 6.5 Snapshots

Every `SNAPSHOT_INTERVAL_MIN` (2) minutes the aggregator sends a window **average** (`recordSnapshot` / `SnapshotRecorded`) and separately the window's **last tick** (`recordReading` / `ReadingRecorded`). Flow charts and alert stories use readings (plus breach details), not averages. When a node joins a live chain (`peers >= 2`, ≈ 3 of 4 validators), it also submits one immediate reading. While locked, window samples are forced to 0.

### 6.6 Reopening a valve (owner reset)

There are three ways in, and they are deliberately different:

| Action | Where | Effect |
| --- | --- | --- |
| `node scripts/admin/reset-sector.js Sector_B` | Laptop A, owner key | On-chain `resetSector`. The aggregator sees the chain open on its next poll (≤ 30 s) and publishes `OPEN_VALVE` (`OWNER_RESET`). This is the canonical path. |
| Press **RESET / OPEN VALVE** in Node-RED, or **Open (MQTT)** in the dashboard | Any laptop | Publishes plain `OPEN_VALVE`. The local aggregator clears its lock, volume and breach counter immediately and writes **nothing** to the chain. If `owner-reset.js` runs on Laptop A it sees this message on that sector's broker, checks the chain and, if still closed, calls `resetSector` as owner. |
| Aggregator's own `OPEN_VALVE` (`OWNER_RESET`, `DAILY_ROLLOVER`) | Aggregator | These carry reasons that only the aggregator uses; every consumer treats them as echoes and ignores them. |

### 6.7 What the dashboard reads

The dashboard polls the chain every second (valve state, cause, quota, volume, latest snapshot, `SectorAlert` logs of the last 5000 blocks) and listens to the local broker through the bridge. See section 11 for the merge rules.

---

## 7. Blockchain layer (Besu)

Files: `blockchain/besu-net/genesis.json`, `blockchain/besu-setup/docker-compose.yml`, `blockchain/besu-setup/.env`, `blockchain/besu-setup/envs/*.env`, `blockchain/besu-net/static/static-nodes-N.json`, `blockchain/besu-net/nodeN/key`.

**Genesis** (`genesis.json`): `chainId 1338`, `londonBlock 0` (no later fork, hence `evmVersion: london`), `zeroBaseFee true`, QBFT `blockperiodseconds 2`, `epochlength 30000`, `requesttimeoutseconds 4`, `emptyblockperiodseconds 3600`, `gasLimit 0x1fffffffffffff`, empty `alloc`, four validators encoded in `extraData`. Because blocks are produced only when there are transactions (plus one empty block per hour), the "latest block" can be up to an hour old on an idle chain; the next mined block gets a fresh timestamp. This is why time-dependent aggregator writes use a fixed gas limit instead of letting the node pre-simulate against an old block.

**Compose** (`docker-compose.yml`, project name `besu-setup`): image `hyperledger/besu:latest`, container name `hydro-node${N1}` (and `hydro-node${N2}` with profile `two`, only on Laptop A via `COMPOSE_PROFILES=two`), flags `--min-gas-price=0`, `--sync-mode=FULL`, `--nat-method=NONE`, `--p2p-host=${MY_IP}` (the laptop's Tailscale IP), RPC API `ETH,NET,WEB3,QBFT,ADMIN,TXPOOL`, `--rpc-http-cors-origins=all`, `--host-allowlist=*`. Ports: P2P `${P2P_PORT_1:-30303}` (node2: 30304) on TCP and UDP; RPC published as `${RPC_BIND:-127.0.0.1}:${RPC_PORT_1:-8545}:8545` (node2: 8546). Mounted inputs: `genesis.json`, `node${N}/key`, `static/static-nodes-${N}.json`. Chain data lives in Docker volumes `data1` and `data2`.

**Env files:** `besu-setup/.env` is the *active* file for the laptop (`N1`, `MY_IP`, `BOOTNODES_FLAG_1`, and on A also `N2`, `COMPOSE_PROFILES`, `BOOTNODES_FLAG_2`). Copy `envs/A.env`, `B.env` or `C.env` over it. The bootnode is `hydro-node1`'s enode on Laptop A.

**Peers:** every node has a `static-nodes-N.json` with the enode URLs of the other three nodes (Tailscale IP plus port; node2 is `:30304`), so the validators find each other without discovery.

**Keys:** `besu-net/nodeN/key` is a validator identity. It is not a wallet for the application and must never be used as `PRIVATE_KEY` or `OWNER_PRIVATE_KEY`.

**Zero gas:** no wallet is funded. All application transactions are **legacy type 0 with `gasPrice: 0`**.

**`chain-client/`:** `node chain.js status` prints `{ rpc, block, peers, validators }` (use it to confirm sync; block numbers must match across laptops), `node chain.js send '<json>'` puts arbitrary JSON on-chain as a data-only transaction, `read 0x<hash>` reads it back, `node print_chain.js` dumps every block.

**Never run `docker compose down -v`.** It deletes the local chain copy (the only exception is the "genesis.json is a directory" mount fix documented in `Instructions.md`; the node then re-downloads the chain).

---

## 8. Smart contracts

Both live in `hydro-contracts/contracts/`. A contract cannot talk to MQTT or a valve: **the aggregator physically closes the valve, the registry re-checks the thresholds and records the decision.**

### 8.1 `WaterQuotaRegistry`

State (`SectorState`, field order is fixed because the aggregator ABI depends on it):

```text
upstreamFlowRate, downstreamFlowRate, deltaQ   (uint256, ×100, L/min)
dailyVolumeUsed, dailyQuotaLimit               (uint256, ×100, litres)
isValveClosed (bool), lastUpdated (block.timestamp)
```

Other storage: `owner`, `leakThreshold` (default `500`), `dayOffsetSeconds`, `dayLengthSeconds` (**immutable**, constructor argument), `manualDayShift`, `sectorExists[id]`, `reporterSector[address] -> sectorId`, `closeCause[id]` (`0` none, `1` leak, `2` quota), `quotaDay[id]`.

| Function | Who | What it does |
| --- | --- | --- |
| `addSector(id, quota)` | owner | Creates a sector, valve open, `quotaDay = currentDay()` |
| `setSectorQuota(id, newQuota)` | owner | Changes the daily quota (emits `QuotaChanged`) |
| `setLeakThreshold(v)` | owner | Changes the global threshold (×100) |
| `setDayOffsetSeconds(v)` | owner | Shifts the day boundary; must be `< dayLengthSeconds` |
| `addReporter(addr, id)` / `removeReporter(addr)` | owner | Binds / unbinds a wallet to **one** sector (several wallets per sector are allowed) |
| `advanceDay()` | owner | `manualDayShift += 1`, so `currentDay()` jumps one day now |
| `resetSector(id)` | owner | Valve open, volume 0, cause cleared (emits `SectorReset`) |
| `transferOwnership(n)` | owner | Hands over admin rights |
| `updateSectorState(id, up, down, deltaQ, volume, quota)` | reporter of that sector | Stores the reading, recomputes and enforces thresholds (see below) |
| `rolloverQuotaDay(id)` | reporter of that sector or owner | Starts the new day for the sector (see below) |
| `currentDay()`, `isReporter(addr)` | anyone (view) | `(block.timestamp + dayOffsetSeconds) / dayLengthSeconds + manualDayShift` |

`updateSectorState` rules:

* The 6-argument signature is kept for ABI stability, but the contract **ignores the passed `deltaQ` and `quota`**: it recomputes `deltaQ = max(up − down, 0)` and uses the owner's stored quota. Only `dailyVolumeUsed` is trusted from the reporter.
* If the valve is already closed it stores the numbers and returns: no new alert, cause unchanged.
* `deltaQ > leakThreshold` (strictly) closes with `closeCause = 1` and event `SectorAlert(id, "ANOMALY_DETECTED", ts)`. Otherwise `dailyVolumeUsed > quota` (strictly) closes with cause 2 and `"QUOTA_EXCEEDED"`. Leak wins.
* A normal update **never reopens** a valve.

`rolloverQuotaDay` reverts with `RolloverNotDue` unless `currentDay() > quotaDay[id]`. It sets `quotaDay`, zeroes the volume and reopens **only a quota closure** (a leak closure stays closed), then emits `DailyRollover(id, dayIndex, valveReopened, ts)`.

Events: `SectorAlert`, `SectorAdded`, `SectorReset`, `DailyRollover`, `QuotaChanged`, `LeakThresholdChanged`, `DayOffsetChanged`, `DayAdvanced`, `ReporterAdded`, `ReporterRemoved`, `OwnershipTransferred`.
Custom errors: `NotOwner`, `ZeroAddress`, `ZeroSectorId`, `SectorAlreadyExists`, `SectorUnknown`, `QuotaMustBePositive`, `ThresholdMustBePositive`, `DayOffsetTooLarge`, `DayLengthMustBePositive`, `AlreadyReporter`, `NotAReporter`, `ReporterSectorMismatch`, `RolloverNotDue`.

### 8.2 `WaterTelemetryLog`

Constructor `(registry, minIntervalSeconds)` (deploy default **100**). It reads reporters and the owner **from the registry**, so a reporter key works for both contracts.

* `recordSnapshot(...)`: window **average**. TooSoon via `lastWriteAt`. Stores `latestSnapshot`, emits `SnapshotRecorded`.
* `recordReading(..., sampleTs)`: point sample for **graphs** and alert-story end. No TooSoon. Emits `ReadingRecorded`. Also used once when a node joins a live mesh (`peers >= 2`).
* `setMinInterval(v)`: registry owner only. Aggregator `SNAPSHOT_INTERVAL_MIN` must stay above this or average snapshots hit `TooSoon`.

Flow charts skip `SNAPSHOT_RECORDED` and plot `READING_REPORTED` (plus breach details / zero markers).

### 8.3 Wallets and trust model

| Wallet | Held by | May do | If it leaks |
| --- | --- | --- | --- |
| `owner` | Laptop A (`hydro-contracts/.env`) | All admin: sectors, quotas, threshold, reporters, reset, advance day, min interval | Full control. Back it up; losing it loses admin rights. Use `transferOwnership` to rotate. |
| `reporterA/B/C` | One laptop each (`middleware/.env`) | Write **only their own sector**, snapshots, rollover | Remove it with `removeReporter`; no chain rebuild needed. A compromised reporter can under-report `dailyVolumeUsed`. |
| Validator keys (`besu-net/nodeN/key`) | The node's laptop | Sign blocks | Network identity; never reuse as an app wallet. |

The aggregator deliberately holds only the low-privilege reporter key. The owner key is read only by Hardhat scripts and by the separate `owner-reset.js` process.

### 8.4 Hardhat project

`hardhat.config.js`: Solidity 0.8.24, `evmVersion: london`, optimizer 200 runs; networks `hardhat` (hardfork london, zero base fee) and `besu` (`RPC_URL`, chain 1338, accounts from `OWNER_PRIVATE_KEY`, `gasPrice 0`). `npx hardhat test` runs registry + telemetry suites (including a "no PUSH0 in bytecode" check); the first run downloads the compiler from `binaries.soliditylang.org`. `deploy.js` deploys the registry (day length), adds the three sectors with their quotas and reporters, deploys the telemetry log, writes `deployments/besu.json`, and prints ready-to-paste `.env` lines for each laptop. **Do not deploy twice** (it creates a second, unused set of contracts). To replace only telemetry after an ABI change: `npx hardhat run scripts/redeploy-telemetry.js --network besu`, then copy the new `telemetry` address into **every** `middleware/.env` (`TELEMETRY_CONTRACT_ADDRESS`) **and** every `frontend/.env` (`VITE_TELEMETRY_ADDRESS`) and restart aggregators + the web dashboard.

---

## 9. The aggregator (edge service)

`middleware/aggregator.js` (about 1,100 lines, single file). One instance per laptop, configured entirely by `middleware/.env`.

### 9.1 Pipeline

1. **Validate input** (`sensor/flow`): JSON with a string `node_id` and a numeric (or numeric-string) `flow_rate`. Values `< 0` or `>= 500` and anything non-numeric are dropped with `[FILTERED]`. Node ids that are neither the upstream id nor in `EXPECTED_DOWNSTREAM` are ignored (`[UNEXPECTED_NODE]`, logged once).
2. **Smooth:** per-node exponential moving average, `cleaned = 0.7 × new + 0.3 × previous` (`ALPHA = 0.7`).
3. **Integrate volume** on each upstream reading: `volume += cleaned / 60 × dt`, with `dt` the real seconds since the previous upstream reading, capped at `STALE_AFTER_SEC`.
4. **Evaluate on a timer** (`EVAL_INTERVAL_SEC`, 2 s), never per message:
   * **Warm-up gate:** no decision until the upstream sensor *and every* expected downstream sensor delivered one valid reading since startup (`[WARMUP] waiting for: ...`). Prevents a false leak when one downstream reports before the others.
   * **Freshness:** a sensor older than `STALE_AFTER_SEC` (10 s) is stale. While any required sensor is stale the leak decision is skipped, the breach counter resets (`[SENSOR_STALE] ...`), and **a stale sensor never closes the valve**. The quota check still runs because volume is cumulative.
   * **Leak:** `ΔQ = upstream − Σ downstream > leakThreshold` must hold for `BREACH_CONSECUTIVE` (2) ticks.
   * **Quota:** `volume > quota`, no debounce. Leak takes precedence.
5. **`triggerBreach`:** lock, set the cause, publish `CLOSE_VALVE` **first**, zero all local sensor values and publish `{"node_id":..., "flow_rate":0}` for the upstream and each downstream node so consumers stop showing a waterfall, persist state, then (live mode) enqueue the chain write. In `DRY_RUN` it only logs the scaled payload.
6. **While locked:** incoming readings are forced to 0 (the simulator may keep publishing 20.0; it is ignored), the sensors never go stale, and snapshots record 0 flow. On MQTT (re)connect a locked aggregator republishes `CLOSE_VALVE` and the zero flows.

### 9.2 Chain writer

One provider, one wallet, one **serial queue** (a single in-order writer), legacy transactions (`type 0`, `gasPrice 0`), RPC timeout 20 s, confirmation timeout 60 s.

* **Breach write** (`updateSectorState`): retried forever with backoff 5 s to 60 s until confirmed. A transaction still in the pool is waited for, never sent twice; a dropped one is resent with the same nonce. A revert (for example a removed reporter) is retried too so the owner can fix the cause. Failure never touches the lock.
* **Rollover** (`rolloverQuotaDay`, gas limit 300000) and telemetry writes (`recordSnapshot` / `recordReading`, gas limit 500000) use a fixed gas limit so the node does not pre-simulate against a possibly old block.
* Payload scaling (`×100`) happens only in `scale()` going out and `fromChain()` coming back.

### 9.3 Chain poll (every `CHAIN_POLL_SEC` = 30 s, and at startup)

Reads `sectorRegistry`, `leakThreshold`, `dayOffsetSeconds`, `dayLengthSeconds`, `manualDayShift`. **The chain values replace the `.env` values** (each change is logged: `[CHAIN] dailyQuotaLimit 5000 -> 50`). If the RPC is down or the sector is missing, the `.env` fallbacks are used (`.env` quota, threshold and day values are only fallbacks).

**Owner-reset sync:** if the aggregator is locked, its breach write is confirmed (`chainLogged`), the chain was seen reporting the valve closed (`chainClosedSeen`) and the chain now reports it open, the owner reset it: it publishes `OPEN_VALVE` (`OWNER_RESET`), clears lock, volume and breach counter (`[CHAIN] Owner reset observed.`). It never does this while the breach write is still pending. If the breach is logged but the chain never showed closed (ΔQ or volume within rounding of the threshold), it warns and keeps the valve closed locally.

### 9.4 Manual `OPEN_VALVE`

Any `OPEN_VALVE` on `actuation/valve` without the aggregator's own reasons clears lock, volume and breach counter locally and writes nothing to the chain (`[RESET] OPEN_VALVE received`). If the chain still says closed it warns that the owner must approve the reset (run `reset-sector.js`, or have `owner-reset.js` running).

### 9.5 State file

`middleware/state/<SECTOR_ID>.json`, written atomically every 10 s and after changes: `dayIndex`, `dayLengthSeconds`, `dayOffsetSeconds`, `dayShift`, `dailyVolumeUsed`, `locked`, `closeCause`, `chainLogged`, `chainClosedSeen`, `pendingBreach`. It is reloaded on start if it is from the current day, so a restart does not erase quota usage or the lock; a pending breach write is re-queued. A leak lock from an earlier day is carried over; a quota lock from an earlier day reopens after the rollover is confirmed. Delete the file only to forget a lock.

### 9.6 Helper processes

* `owner-reset.js` (Laptop A only, section 10.3).
* `diagnose-snapshot.js`: read-only. Uses the same `.env` and checks the telemetry contract is tied to the right registry, the reporter binding, snapshot timing (`TooSoon`), and dry-runs `recordSnapshot` / `recordReading` without sending. Never prints the key.

### 9.7 Log tags

`[CONFIG]` startup validation, `[MQTT]`, `[FILTERED]`, `[UNEXPECTED_NODE]`, `[WARMUP]`, `[TELEMETRY]` (per tick), `[SENSOR_STALE]`, `[ACTUATION]` (valve and zero-flow publishes), `[DAY]`, `[STATE]`, `[RESET]`, `[SNAPSHOT]`, `[DRY RUN]`, `[CHAIN]` (`Reporter 0x... via ...`, `Breach submitted/confirmed`, `Snapshot (average) confirmed`, `Reading (window-last|live) confirmed`, `Quorum reachable/lost`, `Rollover confirmed`, `Owner reset observed`, poll and retry messages), `[ERROR]`.

---

## 10. MQTT, simulation and the owner-reset watcher

### 10.1 Broker and topics

One **Mosquitto 2.x** broker per laptop (`broker/mosquitto.conf`; `per_listener_settings true` must be the first line). The active listener is `127.0.0.1:1883`, anonymous. Laptops B and C open it to the Tailscale network (listener `0.0.0.0` plus a Windows Firewall rule for `100.64.0.0/10` on port 1883, see `Instructions.md`) so Laptop A's `owner-reset.js` can reach them. Optional blocks in the config add a Tailscale-IP listener and a password + ACL protected LAN listener on port 1884 for real ESP32s.

| Topic | Publisher | Subscriber | Payload |
| --- | --- | --- | --- |
| `sensor/flow` | Node-RED / ESP32, and the aggregator (zeros after a close) | aggregator, dashboard bridge | `{"node_id":"Sector_B","flow_rate":20.0}` |
| `actuation/valve` | aggregator, Node-RED button, dashboard (via bridge) | valve relay / Node-RED debug, aggregator, bridge, `owner-reset.js` | `{"command":"CLOSE_VALVE","reason":"ANOMALY_DETECTED"}` or `"QUOTA_EXCEEDED"`; `{"command":"OPEN_VALVE"}` optionally with `"reason":"OWNER_RESET"` or `"DAILY_ROLLOVER"` |

The leak reason is `ANOMALY_DETECTED` everywhere (MQTT and on-chain); it was never `LEAK_DETECTED`.

### 10.2 Simulation (Node-RED)

`simulation/flows*.json` define the tab **HydroLedger Grid Simulation**: two repeating injectors every 2 s (`Upstream_Master` and the downstream sensor, both 20.0 L/min), buttons for **pipe burst** (downstream 2.0, once), **corrupt spike** (upstream 999, must be filtered) and **reset / open valve**, and a debug node on `actuation/valve`. A **single** burst click does not trigger a leak, because the repeating injector overwrites it within 2 s; hold the low reading (publish 2.0 every 0.5 s for 8 s, or disable the "Normal" injector). The downstream node label in the flow **must equal that laptop's `SECTOR_ID`** and its `EXPECTED_DOWNSTREAM`; the dashboard also relies on it.

### 10.3 `owner-reset.js` (Laptop A)

A separate process so that the aggregator never holds the owner key. It reads `hydro-contracts/.env` (`OWNER_PRIVATE_KEY`, `RPC_URL`), `hydro-contracts/deployments/besu.json` and `middleware/.env`, verifies the key really is the contract owner, then subscribes to `actuation/valve` on the brokers of Sector_A (local), Sector_B and Sector_C (Tailscale; defaults `mqtt://100.107.111.92:1883` and `mqtt://100.125.122.118:1883`, overridable with `SECTOR_B_BROKER` / `SECTOR_C_BROKER` in `middleware/.env`). When it sees a plain `OPEN_VALVE` (not one of the aggregator's own reasons) and the chain still shows that sector closed, it calls `resetSector`. Resets are serialised in one queue. `node owner-reset.js secure` watches only Sector_A; B and C must then be reset with `reset-sector.js`.

---

## 11. Frontend dashboard

A pnpm workspace in `frontend/` (Node 20+, pnpm 9). Stack: React 18, Vite 5, TypeScript, Tailwind, TanStack Query, zustand, react-router 6, uPlot, ethers 6.

* `apps/web`: the dashboard on **http://localhost:5173**.
* `apps/bridge`: Node process, **MQTT (`MQTT_URL`, default 1883) to WebSocket (`BRIDGE_PORT`, default 8787)**. Browser to bridge: `{"type":"mqtt.publish","topic":...,"payload":...}`; bridge to browser: `bridge.hello`, `bridge.status`, `mqtt`, `mqtt.published`, `error`.
* `packages/shared`: sector ids, types, constants (`CHAIN_SCALE = 100`, thresholds, topics, default contract addresses), roles/permissions, `fromChain`/`toChain` helpers, plus an FNV-based Merkle demo that the backend does not use.
* `apps/api` and `packages/contracts` are empty placeholders.

**Data path** (`apps/web/src/lib/chain.ts`, `data/liveStore.ts`): a singleton store polls Besu **every second** and listens to the bridge. Merge rules:

* The **chain is authoritative** for valve state, close cause, quota, daily volume.
* For the **local sector** (`VITE_LOCAL_SECTOR_ID`) live flows come from MQTT if fresh (< 15 s); the `Upstream_Master` message and the message whose `node_id` equals the local sector id are treated as upstream and downstream.
* **Remote sectors** come from the chain only. The registry's flow fields change only on a breach write, so for an open valve the latest **telemetry snapshot average** is preferred for overview cards; if it is older than 5 minutes the sector shows 0 and `stale`. Ledger flow charts use `ReadingRecorded` points, not averages.
* A closed valve always displays 0 flow.
* Alerts are built from `SectorAlert` logs of the last 5000 blocks (newest 30); if a valve is closed but no log is found, a local placeholder alert is shown ("Pending on-chain").
* **Open** and **Isolate** go through the relay (section 11.1). The UI waits for the chain to show the valve open and meanwhile shows "awaiting on-chain owner reset".

**Pages:** `/` Overview (KPIs, sector cards, alerts, live chart, integrity, quotas, event feed), `/flow`, `/alerts`, `/quotas`, `/ledger` (snapshots, events, verify-on-chain modal), `/valves`, `/reports` (CSV export), `/admin` (read-only chain config), `/public` (citizen view). Until a wallet is connected the session is **citizen**. After a successful sign-in the session is **admin** or stays **citizen**, depending on the address (section 11.1). Citizens do not see Valves or Admin, and cannot isolate or open a valve.

### 11.1 Wallet authentication

The dashboard does not hold a private key. **Connect Wallet** asks MetaMask to sign a [SIWE](https://eips.ethereum.org/EIPS/eip-4361) message (EIP-4361). The signature proves the person controls that address. The key never leaves MetaMask.

`start-project.ps1` starts the two processes this uses: `relay/` on `http://127.0.0.1:4000` and `valve-gateway/` on this laptop.

1. The web app (`frontend/apps/web/src/lib/relay.ts`) asks `GET /auth/nonce?address=0x...`. The relay stores that nonce for 5 minutes, bound to that address, and will accept it once.
2. MetaMask signs a message whose domain is the page host (`localhost:5173`), chain id is **1338**, and nonce is the one just issued.
3. `POST /auth/login` checks the signature, the domain (`SIWE_DOMAIN`), the chain id, and that the nonce matches the address. It then decides the role:
   * the address equals `OWNER_ADDRESS` in `relay/.env` → **admin**, with no sector of its own (a valve command must name the sector);
   * otherwise `WaterQuotaRegistry.reporterSector(address)` is `Sector_A`, `Sector_B` or `Sector_C` → **admin** for that sector;
   * any other address → **citizen**.
4. The relay returns a JWT (default 15 minutes, `JWT_TTL_SECONDS`). The browser keeps it in `sessionStorage` under `hydroledger.relaySession`. Disconnect, expiry, or a tab with no session returns the user to citizen. The token's issuer is `hydroledger-relay` and its audience is `hydroledger-web`.

**Valve commands.** An admin Open or Isolate calls `POST /valve` with `Authorization: Bearer <jwt>` (at most 10 per minute). Citizens receive 403. The relay builds `sector|command|nonce|issuedAt|requestedBy`, HMAC-SHA256-signs it with `COMMAND_HMAC_SECRET`, and publishes that envelope to `valves/<sector>/command`. `valve-gateway` (this laptop's `SECTOR_ID`) rejects a bad signature, the wrong sector, a timestamp older than `MAX_COMMAND_AGE_SECONDS` (60), or a nonce it has already seen. A command it accepts is republished on the local broker as `{"command":"OPEN_VALVE"|"CLOSE_VALVE","reason":"UI_OPERATOR"}` on `actuation/valve`. From there the aggregator behaves as it does for any other valve message.

**Secrets.** If `JWT_SECRET` or `COMMAND_HMAC_SECRET` is missing or still `change-me` / `change-me-too`, the first start writes random values to the repo-root `.local-secrets.json`. The relay and the valve-gateway on the same laptop both read that file. Each laptop has its own file. Do not copy it between laptops, and do not commit it.

**One-time env, before the first `start-project.ps1` that should accept a login:**

| File | What to set |
| --- | --- |
| `relay/.env` (from `relay/.env.example`) | `RPC_URL` = this laptop's Besu RPC (A `http://127.0.0.1:8546`, B and C `http://127.0.0.1:8545`). `REGISTRY_ADDRESS` from `hydro-contracts/deployments/besu.json`. `OWNER_ADDRESS` = the contract owner. Leave the two secrets as the placeholders. |
| `valve-gateway/.env` (from `valve-gateway/.env.example`) | `SECTOR_ID` = this laptop's sector. Leave `COMMAND_HMAC_SECRET=change-me-too`. |
| `frontend/.env` | `VITE_LOCAL_SECTOR_ID` = the same sector. `VITE_RELAY_URL=http://127.0.0.1:4000`. |

**Sign in:**

1. MetaMask → Add wallet → Import account → paste this laptop's reporter key (`PRIVATE_KEY` in `middleware/.env`). The owner key (`OWNER_PRIVATE_KEY` in `hydro-contracts/.env`) also signs in as admin. Laptops B and C should import only their own reporter key.
2. Open http://localhost:5173 → **Connect Wallet** → select that account → sign the message.
3. The top bar shows **ADMIN**. Any other address stays **CITIZEN**.

`GET` and `POST /chain-query` on the relay are not behind this login. They are the same read-only queries as `hydro-contracts/scripts/admin/chain-query.js`, for the Ledger page.

This login does not replace the chain's owner and reporter rules. A signed-in admin can ask the local broker to open or close a valve. Reopening a leak on-chain still requires the owner (`reset-sector.js` or `owner-reset.js`). Node-RED can still publish `OPEN_VALVE` or `CLOSE_VALVE` straight to `actuation/valve`, and the MQTT bridge does not check the JWT.

The frontend never writes to the chain. It reads with ethers using hand-copied ABIs in `apps/web/src/lib/abis.ts`; keep them in sync with the contracts.

---

## 12. Configuration reference

### 12.1 `middleware/.env` (aggregator; there is no `.env.example` in the repo)

| Variable | Default | Meaning |
| --- | --- | --- |
| `DRY_RUN` | unset = **live** | Only the exact string `true` enables dry run (no RPC calls at all, logs what it would write). Anything else, including unset, is live mode |
| `MQTT_BROKER_URL` | `mqtt://127.0.0.1:1883` | This laptop's broker |
| `RPC_URL` | none (live) | **A: `http://127.0.0.1:8546`; B and C: `http://127.0.0.1:8545`** |
| `PRIVATE_KEY` or `KEYSTORE_PATH` + `KEYSTORE_PASSWORD` | none (live) | This laptop's **reporter** key |
| `CONTRACT_ADDRESS`, `TELEMETRY_CONTRACT_ADDRESS` | none (live) | From `deployments/besu.json` |
| `SECTOR_ID` | required | `Sector_A`, `Sector_B` or `Sector_C` |
| `UPSTREAM_NODE_ID` | `Upstream_Master` | Inlet sensor id |
| `EXPECTED_DOWNSTREAM` | required | Comma list of outlet sensor ids (at least one) |
| `LEAK_THRESHOLD` | `5.0` | L/min, fallback only (chain wins) |
| `DAILY_QUOTA_LIMIT` | `5000` | Litres, fallback only (chain wins) |
| `DAY_LENGTH_SECONDS`, `DAY_OFFSET_SECONDS` | `600`, `0` | Fallbacks only (chain wins); offset must be below the day length |
| `EVAL_INTERVAL_SEC`, `STALE_AFTER_SEC`, `BREACH_CONSECUTIVE` | `2`, `10`, `2` | Evaluation tick, staleness, leak debounce |
| `SNAPSHOT_INTERVAL_MIN` | `2` | Must stay above the contract's 100 s minimum |
| `CHAIN_POLL_SEC` | `30` | How often chain config is re-read |
| `STATE_DIR` | `./state` | State file folder (gitignored) |
| `SECTOR_B_BROKER`, `SECTOR_C_BROKER` | tailnet IPs | Only for `owner-reset.js` on Laptop A |

### 12.2 `hydro-contracts/.env` (Laptop A; read-only scripts on B/C need only `RPC_URL`)

`OWNER_PRIVATE_KEY`, `RPC_URL` (default `http://127.0.0.1:8545`), `REPORTER_ADDRESS_A/B/C` (addresses, not keys), `INITIAL_QUOTA_LITERS_A/B/C` (5000), `MIN_SNAPSHOT_INTERVAL_SECONDS` (100), `DAY_LENGTH_SECONDS` (600, fixed at deploy). A reading-only laptop without `deployments/besu.json` can instead set `CONTRACT_ADDRESS` and `TELEMETRY_CONTRACT_ADDRESS`. To upgrade only telemetry after a snapshot ABI change: `npx hardhat run scripts/redeploy-telemetry.js --network besu` — then refresh `TELEMETRY_CONTRACT_ADDRESS` / `VITE_TELEMETRY_ADDRESS` on all laptops (see §12.4).

### 12.3 `blockchain/besu-setup/.env`

`N1` (node number), `MY_IP` (Tailscale IP), `BOOTNODES_FLAG_1`; Laptop A also `N2`, `COMPOSE_PROFILES=two`, `BOOTNODES_FLAG_2`. Optional overrides: `P2P_PORT_1/2`, `RPC_PORT_1/2`, `RPC_BIND`.

### 12.4 `frontend/.env`

`VITE_RPC_URL` (A: `http://127.0.0.1:8546`; B/C: `http://127.0.0.1:8545`), `VITE_CHAIN_ID` (1338), `VITE_CHAIN_NAME`, `VITE_REGISTRY_ADDRESS`, `VITE_TELEMETRY_ADDRESS`, `VITE_BRIDGE_WS_URL` (`ws://127.0.0.1:8787`), `VITE_LOCAL_SECTOR_ID` (this laptop's sector), `VITE_RELAY_URL` (`http://127.0.0.1:4000`, wallet sign-in and chain-query). `MQTT_URL` and `BRIDGE_PORT` are listed in the same file but the bridge reads them from the **process environment**, not from `.env`; export them in the shell if you need non-default values.

**Address sync (easy to get wrong):** `VITE_REGISTRY_ADDRESS` and `VITE_TELEMETRY_ADDRESS` must match `hydro-contracts/deployments/besu.json` **and** each laptop's `middleware/.env` (`CONTRACT_ADDRESS` / `TELEMETRY_CONTRACT_ADDRESS`). After `deploy.js` or `redeploy-telemetry.js`, update **every** laptop's `frontend/.env` and restart the web process (Vite caches env at startup). If you leave an old `VITE_TELEMETRY_ADDRESS`, the dashboard still shows **your** sector from MQTT, but remotes stay at **0 L/min** and **Sectors online** stays low even when snapshots are confirming in the aggregator log.

---

## 13. Operating the system

**Set up a laptop:** follow [`Instructions.md`](./Instructions.md). **Per-folder docs:**

| Folder | README |
| --- | --- |
| `blockchain/` | Besu network, nodes, firewall, chain client |
| `broker/` | Mosquitto install, listeners, topics, ESP32 LAN option |
| `middleware/` | Aggregator behaviour, `.env`, tests, going live, owner-reset, diagnostics |
| `simulation/` | Node-RED flows, which file goes on which laptop, leak demo |
| `hydro-contracts/` | Contracts, wallets, deploy, owner admin scripts |
| `frontend/` | Dashboard, bridge, data flow, env, API contract (`API_CONTRACT.md`) |
| `relay/`, `valve-gateway/` | No folder README. Sign-in and signed valve commands are section 11.1 |

**Daily start (every laptop).** Docker Desktop and Tailscale connected. Laptop A's Besu nodes must be up before B or C. From the repo root:

```powershell
.\start-project.ps1                 # laptops B and C: full stack
.\start-project.ps1 -Owner          # laptop A: also runs owner-reset.js (all sectors)
.\start-project.ps1 -Secure         # laptop A: owner-reset.js secure (Sector_A only)
.\start-project.ps1 -Frontend       # bridge + web only
.\start-project.ps1 -Backend        # broker, Node-RED, aggregator, relay, valve-gateway
.\start-project.ps1 -Backend -Secure
```

`-Frontend` and `-Backend` cannot be combined. With neither flag, both sides start. `-Owner` and `-Secure` together run owner-reset in secure mode. `-Frontend` does not start owner-reset.

The script runs `docker compose up -d` in `blockchain/besu-setup` when the Besu containers are not already running, and leaves them alone when they are. It stops a running Windows Mosquitto service so port 1883 is free, then starts Mosquitto, Node-RED, the relay, the valve-gateway, and (on `-Owner` or `-Secure`) `owner-reset.js` with no windows. The **aggregator runs in this same window**. Bridge and web are hidden too; the script opens http://localhost:5173. The first frontend start runs `pnpm install` if `frontend/node_modules` is missing, then builds `@hydroledger/shared`.

Ctrl+C, the aggregator exiting, or closing this window stops every process the script started. Besu containers keep running. Stop those later with `docker compose down` from `besu-setup` (never `-v`). Hidden logs are in `logs\`.

Node-RED must already have this laptop's flow deployed (section 10.2 and `Instructions.md` step 6b). `relay/.env` and `valve-gateway/.env` must exist before sign-in will work (section 11.1). Check sync with `node chain.js status` from `blockchain/chain-client` when the chain looks behind.

**Owner commands** (Laptop A, in `hydro-contracts/`, all use the `besu` network):

| Command | Purpose |
| --- | --- |
| `node scripts/admin/read-history.js Sector_B` | Human-readable history (summary plus every block grouped under the previous snapshot). Read-only, any laptop |
| `node scripts/admin/read-sector.js Sector_B` | Raw state, close cause, quota day, latest snapshot, recent events. Read-only |
| `node scripts/admin/set-quota.js Sector_B 50` | Change a quota (litres); aggregators follow within about 30 s |
| `node scripts/admin/reset-sector.js Sector_B` | Reopen a sector on-chain |
| `npm run advance-day` (`-- Sector_B`, `-- --day-only`) | Force a new quota day now |
| `node scripts/admin/add-reporter.js Sector_B 0x...` | Bind (rebind) a reporter wallet to a sector |
| `node scripts/admin/set-min-interval.js 100` | Change the snapshot minimum gap |
| `node scripts/admin/check-rollover.js Sector_A 0x...` | Explain why a rollover or snapshot is refused (read-only) |
| `node scripts/make-wallets.js` | Create owner + 3 reporter wallets into `wallets.local.json` |
| `npx hardhat run scripts/deploy.js --network besu` | One-time deploy |

`setLeakThreshold`, `setDayOffsetSeconds`, `removeReporter` and `transferOwnership` have no script; use a Hardhat console session.

**Quick health checks:** `node chain.js status` (blocks match across laptops, peers ≥ 1, 4 validators); aggregator log shows `[CHAIN] Reporter 0x... via ...` matching the laptop's reporter and **no** `using .env fallback` line; `read-history.js` shows each sector with at least one snapshot and one new-quota-day entry.

**Testing:** contracts `npx hardhat test` (32 cases). Frontend `pnpm test`, `pnpm typecheck`, `pnpm lint`. The aggregator has no automated tests; use the dry-run procedure in `middleware/README.md`.

---

## 14. Design decisions and invariants

* **Close first, log later.** Valve protection runs on a local timer and never awaits the chain; the audit write is queued and retried indefinitely. Chain problems neither delay nor undo a closure.
* **Reopen needs the chain.** A leak lock clears only after the owner resets on-chain; a quota lock clears only after the rollover is confirmed. A local `OPEN_VALVE` button re-arms the local aggregator but does not change the chain.
* **Chain values win.** Quota, threshold and the day clock are read from the contract every 30 s; `.env` values are fallbacks for an unreachable chain.
* **×100 integers.** The EVM has no floats; scaling is done in exactly one place per side (`scale()` / `fromChain()` in the aggregator, `fromChain`/`toChain` in the frontend).
* **London EVM, legacy zero-gas transactions.** The chain has no fork after London, so later opcodes would fail; free gas means unfunded wallets, and legacy `type 0` transactions avoid fee-market logic.
* **One reporter wallet per sector.** The contract binds an address to one sector; a compromised key damages only that sector and is removable on-chain.
* **The contract recomputes.** `deltaQ` and quota are never trusted from the reporter; the registry re-derives the decision.
* **Debounce and warm-up.** A leak must hold 2 ticks and all sensors must have reported, so noise and start-up order cannot close a valve. A stale sensor never closes a valve.
* **Snapshots are best effort, breaches are not.** Snapshots are skipped on failure; breach writes retry until confirmed.
* **Serial writer, fixed gas limits for time-dependent writes.** One queue avoids nonce clashes; fixed gas limits avoid pre-simulation against an hour-old latest block.
* **Owner key isolation.** Only Hardhat scripts and `owner-reset.js` can read it; the aggregator cannot reset a sector on-chain.
* **Per-laptop brokers.** Each sector is self-contained, so sensor names need only be unique within one laptop.

---

## 15. Known limitations and gotchas (current state)

These were found by reading the code and files in this repository. None are hidden; they are listed so nobody is surprised.

1. **`simulation/flows.json` currently contains the `Sector_C` flow** (it is byte-identical to `flows.sector-c.json`), although the docs call it the `Sector_B` flow. Laptop B importing it would wait forever on `[WARMUP] waiting for: Sector_B`. `make-sector-flows.js` assumes `flows.json` contains `Sector_B`; run now, it would overwrite `flows.sector-a.json` and `flows.sector-c.json` with copies of the `Sector_C` flow. Until `flows.json` is restored, create a Sector_B flow with `(Get-Content simulation\flows.json) -replace 'Sector_C','Sector_B' | Set-Content simulation\flows.sector-b.json` and do not run the generator. `Instructions.md` (kept verbatim) still tells Laptop B to import `flows.json`.
2. **`blockchain/set-ips.js` only replaces the `IP_A`, `IP_B`, `IP_C` placeholders**, which are already filled in. If a Tailscale IP changes it reports "nothing to replace"; edit `envs/*.env`, `static/static-nodes-*.json` (and the bootnode enode host) by hand.
3. **Stray empty directories** `blockchain/besu-net/node/key/` and `blockchain/besu-net/static/static-nodes-.json/` were created by Docker when `N1` was empty. They are safe to delete.
4. **The dashboard's citizen view hard-codes `Sector_C`** as "your sector" (`getLiveCitizenSnapshot`), and the local-sector fallback is also `Sector_C`. Set `VITE_LOCAL_SECTOR_ID` for the main dashboard; the public page still highlights `Sector_C`.
5. **The bridge listens on all interfaces** (the `ws` default) even though its startup log says `127.0.0.1`, and it publishes any topic a client asks for. Do not expose port 8787 through the firewall.
6. **Bridge env vars** (`MQTT_URL`, `BRIDGE_PORT`) are not loaded from `frontend/.env`.
7. **Dashboard sign-in is per laptop, and it is not the only way onto the broker.** Admin versus citizen is decided by the relay after a MetaMask signature (section 11.1). Node-RED can still publish `OPEN_VALVE` or `CLOSE_VALVE` directly to `actuation/valve`, and the MQTT bridge does not check the JWT. On-chain writes still require the reporter or owner key.
8. **A manual `OPEN_VALVE` does not cancel a breach write that is still retrying.** The aggregator clears its lock, but the queued `updateSectorState` keeps retrying and can still land afterwards, so the chain can show the sector closed although the local valve was reopened. Fix the chain state with `reset-sector.js`.
9. **`dailyVolumeUsed` is trusted from the reporter.** A compromised reporter can under-report; remove its key on-chain to contain it.
10. **Clocks matter.** The aggregator computes the day from the laptop clock, the contract from `block.timestamp`. A few seconds of skew only delays the rollover (it retries every 15 s); a badly wrong clock delays it a lot. Run `w32tm /resync` on Windows.
11. **`owner-reset.js` default broker addresses are hard-coded Tailscale IPs** and require the B/C brokers to accept tailnet connections. If a laptop's IP changes, set `SECTOR_B_BROKER` / `SECTOR_C_BROKER`.
12. **`hyperledger/besu:latest` is not pinned**; a future image could change behaviour. `mosquitto.conf` is listed in `.gitignore`, so check the listener after pulling.
13. **`passwords.txt` and `acl.conf`** (optional ESP32 LAN listener) are not in `.gitignore`; never commit them.
14. **`frontend/packages/shared/src/merkle.ts` is a demo** (FNV hash, not keccak) that nothing in the live path uses; the backend has no Merkle batches.
15. **No `.env.example` exists in `middleware/`**; the template is in section 12.1 and `middleware/README.md`.
16. **Stale `VITE_TELEMETRY_ADDRESS` after a telemetry redeploy.** The old `WaterTelemetryLog` address keeps working as a contract, so the UI does not error — it just never sees new averages. Symptom: local sector OK, remotes `0` / low "Sectors online". Fix: paste `telemetry` from `deployments/besu.json` into every `frontend/.env` and restart Vite.

---

## 16. How to extend it

* **Add a sector:** the owner calls `addSector(id, quota)` and `addReporter(addr, id)` (no script; `deploy.js` hard-codes A/B/C, so use a Hardhat console), then add the id to `SECTOR_IDS` and `SECTOR_BYTES32` in `frontend/packages/shared/src`, create a flow with a matching label, and run an aggregator for it with its own reporter wallet, `SECTOR_ID` and `EXPECTED_DOWNSTREAM`.
* **Add a downstream sensor to a sector:** publish it to `sensor/flow` with a new `node_id` and add that id to `EXPECTED_DOWNSTREAM`; the aggregator sums all expected downstream sensors.
* **Change the leak threshold or quota at runtime:** `setLeakThreshold` (console) or `set-quota.js`; aggregators pick it up within `CHAIN_POLL_SEC`.
* **Change the day length:** it is immutable; redeploy with a new `DAY_LENGTH_SECONDS` (and then update the addresses everywhere), or use `setDayOffsetSeconds` / `advance-day` for demos.
* **Use real ESP32 devices:** enable the LAN listener (`OPTIONAL 2` in `mosquitto.conf`), have devices publish `{"node_id":..., "flow_rate":...}` to `sensor/flow` and act on `actuation/valve`; no aggregator change is needed.
* **Add a contract function or event:** update the Solidity, the tests, the human-readable ABIs in `middleware/aggregator.js`, `hydro-contracts/scripts/admin/common.js` and `frontend/apps/web/src/lib/abis.ts`, redeploy, and refresh `deployments/besu.json` and all addresses.

---

## 17. Glossary

| Term | Meaning |
| --- | --- |
| Sector | One supplied zone with its own valve, quota, aggregator and reporter wallet |
| Upstream / downstream | Inlet sensor of the whole network (`Upstream_Master`) / outlet sensor(s) of a sector |
| ΔQ (`deltaQ`) | `upstream − Σ downstream`, in L/min; positive means water is missing |
| Leak threshold (ε) | ΔQ above which a leak is declared (5.0 L/min) |
| Quota / quota day | Litres allowed per sector per "day"; a day is 600 s in this deployment |
| Warm-up | Start-up phase before every required sensor has reported once |
| Stale sensor | No valid reading for more than `STALE_AFTER_SEC` |
| Breach | A confirmed leak (`ANOMALY_DETECTED`) or quota overrun (`QUOTA_EXCEEDED`) |
| Close cause | `0` none, `1` leak, `2` quota (on-chain `closeCause`) |
| Reporter | Wallet bound to one sector that may write that sector's data. The same address signs in to the dashboard as admin for that sector |
| Owner | The contract administrator wallet (Laptop A). The same address signs in to the dashboard as admin |
| Citizen | A dashboard session with no owner or reporter address: read-only, no valve commands |
| SIWE | Sign-In with Ethereum. MetaMask signs a login message; the relay checks it and issues a JWT |
| Relay | `relay/` on port 4000: nonce, login, JWT, and the signed valve envelope |
| Valve gateway | `valve-gateway/`: checks that envelope, then publishes `actuation/valve` on the local broker |
| Snapshot | A 2-minute **averaged** window in `WaterTelemetryLog` (`SnapshotRecorded`). Charts use separate **readings** (`ReadingRecorded`) instead |
| Rollover | Starting a new quota day for a sector (`rolloverQuotaDay`) |
| Bootnode | `hydro-node1`, the peer other nodes use to find the network |
| QBFT | Besu's Byzantine-fault-tolerant proof-of-authority consensus |
| Tailscale | The private network (100.64.0.0/10 addresses) that links the laptops |
| Dry run | `DRY_RUN=true`: the aggregator makes no RPC calls and only logs payloads |
