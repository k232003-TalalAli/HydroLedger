# HydroLedger — SRS Project Facts Part 2 (deep verification)

> Companion to `SRS_PROJECT_FACTS.md` (Part 1). **Does not overwrite Part 1.** Facts are repo-verified or command-executed. Status tags: **[IMPLEMENTED]**, **[PARTIAL]**, **[MOCKED/SIMULATED]**, **[PLANNED/TODO]**, **[REMOVED]**. Gaps: `NOT FOUND IN REPO` / `NEEDS HUMAN INPUT`.
>
> **Snapshot commit:** `fe4898c75cafbac763c1904d39cc5f8d5ae06216` (2026-11-29)  
> **Evidence run date:** 2026-11-29 (local)  
> **Tool versions:** Node `v24.14.0`, npm `11.9.0`, pnpm `9.15.9`, Hardhat `2.29.2`

---

# A. Re-verification of Part 1

## Exact `it(` counts per test file

| File | `it(` count | Evidence |
| --- | ---: | --- |
| `hydro-contracts/test/registry.test.js` | **26** | grep `\bit\s*\(` |
| `hydro-contracts/test/telemetry.test.js` | **5** | grep |
| `frontend/packages/shared/src/roles.test.ts` | **2** | grep |
| `frontend/packages/shared/src/merkle.test.ts` | **2** | grep |
| `frontend/packages/shared/src/scale.test.ts` | **2** | grep |
| `frontend/apps/web/src/lib/format.test.ts` | **4** | grep |
| `frontend/apps/web/src/components/ui/StatusGlyph.test.tsx` | **2** | grep |
| `frontend/apps/web/src/components/shell/Sidebar.test.tsx` | **2** | grep |
| **Totals** | contracts **31**; frontend **14** | executed `npm test` / `pnpm test` |

Part 1 said “~26” / “~5” / “~31” — **exactified above**.

## Besu validators: genesis / compose / README

| Source | Claim / fact | Evidence |
| --- | --- | --- |
| `blockchain/besu-net/qbftConfigFile.json` | `"nodes": { "generate": true, "count": 4 }` | file |
| `blockchain/besu-net/genesis.json` `extraData` | **4** validator addresses decoded from RLP: `0xb963917570806e562ac26db4d275afe2981188a4`, `0x6c197ba413734cc5f47a4e68164f74ded8961b67`, `0x41f0790754fec2f7640d6bc7b4be5317de0fdbf9`, `0xb2c63a3ff6cae025238392e78fbae0d8b65db3fa` | decode of `extraData` |
| `blockchain/besu-net/node1`…`node4/key` | 4 key files present (SECRET — not printed) | glob |
| `blockchain/besu-setup/docker-compose.yml` | Services `node_a` (+ optional `node_b` profile `two`); image `hyperledger/besu:latest` (unpinned) | compose |
| README / blockchain README | “4 validators”, 3 of 4 for quorum | [README.md], [blockchain/README.md] |

**Verdict:** genesis/config/keys/docs agree on **4 validators**. Compose instantiates **1** container per laptop env (`N1`), and **2** on Laptop A via profile `two`. **[IMPLEMENTED]**

## Mosquitto conf bind/auth (secrets redacted)

| Item | Fact | Status |
| --- | --- | --- |
| Files present | `broker/mosquitto.conf`, `broker/README.md` | verified |
| `.gitignore` | line `mosquitto.conf` (name gitignored; file still present locally) | [.gitignore:18] |
| Active listener | `listener 1883 0.0.0.0` + `allow_anonymous true` | [broker/mosquitto.conf] |
| `per_listener_settings` | `true` (must be first) | same |
| Optional Tailscale listener | commented (`listener 1883 100.x.x.x`) | same |
| Optional ESP32 LAN `:1884` | commented; would set `allow_anonymous false`, `password_file passwords.txt`, `acl_file acl.conf` | same |
| `passwords.txt` / `acl.conf` | **NOT FOUND IN REPO** (documented only) | glob |

Part 1 noted README default `127.0.0.1:1883` vs possible `0.0.0.0` — **confirmed**: on-disk conf binds **`0.0.0.0:1883` anonymous**.

## `operator` role

| Location | Finding |
| --- | --- |
| `frontend/packages/shared/src/roles.ts` `ROLES` | `['citizen','admin']` only — no `operator` |
| Code mentions | comments/errors only: `dto.ts` “operator secrets”; `types.ts` “operator controls”; valve-gateway reason `"UI_OPERATOR"` |
| `/public` route | **NOT FOUND** in `router.tsx` or web TS/TSX |

## Reporter / owner addresses (public only)

| Role | Address | Evidence |
| --- | --- | --- |
| Owner / deployer | `0x837C669BC2d402cac4Ef70555B17adbFa41eB31b` | [hydro-contracts/deployments/besu.json `deployer`], [relay/.env.example `OWNER_ADDRESS`] |
| Sector_B reporter | `0xD5dED0965DC92CA48ff2B373Dd374da1f3f61B49` | [Instructions.md table] |
| Sector_C reporter | `0xe03f702123677fFb9030724447fb9B9da6b157FE` | [Instructions.md]; this laptop `middleware/.env` has `SECTOR_ID=Sector_C` and wallet address derives to this (key **not** printed) |
| Sector_A reporter | **NEEDS HUMAN INPUT** — not listed in Instructions.md; `REPORTER_ADDRESS_A` empty in `.env.example`; no public address committed | [hydro-contracts/.env.example], [Instructions.md] |

Deploy script binds reporters from env at deploy time: `addSector` + `addReporter` for A/B/C with quotas from `INITIAL_QUOTA_LITERS_*` default **5000** L → scaled `×100` [hydro-contracts/scripts/deploy.js:19–48].

## Part 1 claims that could not be re-verified / corrections

| Part 1 claim | Re-verify result |
| --- | --- |
| `it(` “~26/~5/~31” | Exact 26+5=31 contracts; 14 frontend |
| Mosquitto default bind 127.0.0.1 | **Contradicted** by local `broker/mosquitto.conf` (`0.0.0.0`) |
| middleware README: manual `OPEN_VALVE` clears lock | **Contradicted** by code — lock stays until chain OPEN [aggregator.js `onValveMessage`:326–369] |
| Sector_A reporter address | **Not in public docs** |
| Coverage/gas “NOT FOUND” | **Now executed** this run (see §G); artifacts deleted after |
| Physical ESP32 / Tailscale live topology | Docs only — not runnable verification here |

---

# B. Deployment topology

## Sector table

| Sector ID | Upstream node | Expected downstream | Quota (deploy default) | Leak ε (chain default) | Reporter address | Laptop / host | Local broker | Besu RPC | Services on that host |
| --- | --- | --- | ---: | ---: | --- | --- | --- | --- | --- |
| `Sector_A` | `Upstream_Master` (default) | `Sector_A` | 5000 L | 5.0 L/min (`leakThreshold=500` ×100) | **NEEDS HUMAN INPUT** | A (`envs/A.env`) | `mqtt://127.0.0.1:1883` | `http://127.0.0.1:8546` (node2) | Mosquitto, Node-RED, aggregator, owner-reset, hydro-node1+2, relay/gateway/dashboard as needed |
| `Sector_B` | `Upstream_Master` | `Sector_B` | 5000 L | 5.0 L/min | `0xD5dED…1f3f61B49` | B | local `:1883` | `:8545` (node3) | Mosquitto, Node-RED (`flows.json`), aggregator, hydro-node3 |
| `Sector_C` | `Upstream_Master` | `Sector_C` | 5000 L | 5.0 L/min | `0xe03f7…6b157FE` | C | local `:1883` | `:8545` (node4) | Mosquitto, Node-RED (`flows.sector-c.json`), aggregator, hydro-node4 |

Evidence: [middleware/README.md:14–18,50–52], [Instructions.md:5–12], [WaterQuotaRegistry.sol `leakThreshold = 500`], [deploy.js quotas].

## `addSector` / `addReporter` / `setSectorQuota` call sites

| Call | Where | Values |
| --- | --- | --- |
| `addSector(id, quotas[name])` | `scripts/deploy.js` loop `Sector_A/B/C` | `id=encodeBytes32String(name)`; quota = `INITIAL_QUOTA_LITERS_*` or default **5000** → `BigInt(Math.round(liters*100))` |
| `addReporter(reporters[name], id)` | same loop | from `REPORTER_ADDRESS_A/B/C` env (required at deploy) |
| `setSectorQuota` | `scripts/admin/set-quota.js` | CLI: `Sector_*` + liters → scaled ×100; example docs `Sector_B 50` |
| No dedicated `addSector` admin script | README: Hardhat console only for extra sectors | [hydro-contracts/README.md] |

## Network diagram (text)

```
[Laptop A]                    [Laptop B]                    [Laptop C]
 Tailscale 100.x …             Tailscale 100.x …             Tailscale 100.x …
 ┌──────────────────┐         ┌──────────────────┐         ┌──────────────────┐
 │ Besu hydro-node1 │◄─P2P───►│ Besu hydro-node3 │◄─P2P───►│ Besu hydro-node4 │
 │ Besu hydro-node2 │ 30303   │ RPC :8545        │         │ RPC :8545        │
 │ RPC :8545/:8546  │         │ Mosquitto :1883  │         │ Mosquitto :1883  │
 │ Mosquitto :1883  │         │ Aggregator B     │         │ Aggregator C     │
 │ Aggregator A     │         │ Node-RED         │         │ Node-RED         │
 │ owner-reset.js   │─MQTT───►│ (optional remote │◄────────│                  │
 │ (watches B/C     │ Tailscale broker URLs)     │         │                  │
 │  brokers)        │         └──────────────────┘         └──────────────────┘
 │ Contracts owner  │
 │ Relay :4000      │◄──HTTP── Dashboard Vite :5173 (any laptop)
 │ Valve-gateway    │◄──MQTT── valves/{Sector}/command
 │ Bridge WS :8787  │◄──WS──── browser
 └──────────────────┘
```

Assumptions from docs: Tailscale for P2P + optional remote MQTT; LAN optional ESP32 `:1884` [blockchain/README.md], [broker/mosquitto.conf], [owner-reset.js:46–50].

## Startup order / dependencies

1. Tailscale up (if used) → Mosquitto (bind address must exist for Tailscale listener).  
2. Besu compose on A (both nodes) before B/C [Instructions.md].  
3. Wait for peer sync / matching block numbers.  
4. Deploy contracts once on A (if not already) → distribute addresses.  
5. Per laptop: Node-RED sim → aggregator (`DRY_RUN` then live) → (A) `owner-reset.js`.  
6. Relay + valve-gateway → bridge → Vite web.  

Dependency: aggregator needs MQTT; live mode needs RPC + reporter key; UI needs RPC + bridge; valve UI needs relay JWT + gateway HMAC + local MQTT.

---

# C. Aggregator deep-dive (`middleware/aggregator.js`, `owner-reset.js`)

## State machine

| State / flag | Meaning | Set by | Cleared by |
| --- | --- | --- | --- |
| `locked` | Local valve closed | `triggerBreach`, restore | `clearLock` (owner reset sync / dry-run quota rollover / chain-already-open OPEN) |
| `closeCause` | `0` none / `1` leak / `2` quota | breach | `clearLock` |
| `chainLogged` | Breach tx confirmed | `markBreachLogged` | `clearLock` |
| `chainClosedSeen` | Poll saw `isValveClosed` after log | `pollChain` | `clearLock` |
| `pendingBreach` | Scaled payload awaiting confirm | `triggerBreach` | confirm / clear |
| `breachCount` | Consecutive leak ticks | `evaluate` | reset on clear ΔQ / stale / breach |
| `breachSeq` | Monotonic breach id | increment on breach | — |
| `dayIndex` | Local quota day | clock / restore | advance in `rollDay` |
| `needsRollover` / `rolloverQueued` | Pending chain day advance | day change / restore | `beginRollover` / finish |
| `chainValveClosed` | Last poll | `pollChain` | — |
| `snapshotBusy` | Snapshot in queue | `flushSnapshot` | finally |
| Warm-up | Missing sensors | until all reported | — |
| Stale | Any sensor age > `STALE_AFTER_SEC` | skip ΔQ close | clear |

**Transitions (summary):** OPEN/unlocked → leak/quota → `triggerBreach` → MQTT CLOSE + zeros + queue chain → `chainLogged` → poll sees closed → later poll sees open → MQTT OPEN `OWNER_RESET` + `clearLock`. Quota day rollover may OPEN with `DAILY_ROLLOVER` if cause==2. Manual MQTT OPEN does **not** unlock while chain closed [aggregator.js:349–369].

## Config keys

| Name | Default | Unit / type | Validation | Effect |
| --- | --- | --- | --- | --- |
| `DRY_RUN` | unset=live | string `true` only | exact | No RPC; log payloads |
| `SECTOR_ID` | required | string | encodeBytes32String | Sector identity |
| `MQTT_BROKER_URL` | `mqtt://127.0.0.1:1883` | URL | — | Broker |
| `UPSTREAM_NODE_ID` | `Upstream_Master` | string | — | Inlet id |
| `EXPECTED_DOWNSTREAM` | required | CSV ids | ≥1 ≠ upstream | Outlets |
| `LEAK_THRESHOLD` | `5` | L/min | >0 | Fallback ε |
| `DAILY_QUOTA_LIMIT` | `5000` | L | >0 | Fallback quota |
| `EVAL_INTERVAL_SEC` | `2` | s | >0 | Eval timer |
| `STALE_AFTER_SEC` | `10` | s | >0 | Stale + dt cap |
| `BREACH_CONSECUTIVE` | `2` | int | whole >0 | Leak debounce |
| `SNAPSHOT_INTERVAL_MIN` | `4` | min | >0 | Snapshot timer |
| `CHAIN_POLL_SEC` | `30` | s | >0 | Poll timer |
| `DAY_LENGTH_SECONDS` | `600` | s int | >0 | Fallback day |
| `DAY_OFFSET_SECONDS` | `0` | s | ≥0; `< dayLength` | Fallback offset |
| `STATE_DIR` | `./state` | path | — | State files |
| `RPC_URL` | required live | URL | — | Besu |
| `CONTRACT_ADDRESS` | required live | address | `isAddress` | Registry |
| `TELEMETRY_CONTRACT_ADDRESS` | required live | address | — | Telemetry |
| `PRIVATE_KEY` / `KEYSTORE_*` | one required live | secret | — | Reporter wallet |

Constants (not env): `ALPHA=0.7`, `CONFIRM_TIMEOUT_MS=60000`, `RPC_TIMEOUT_MS=20000`, `RETRY_MIN_MS=5000`, `RETRY_MAX_MS=60000`, `ROLLOVER_RETRY_MS=60000`, `ROLLOVER_NOT_YET_MS=15000`, `ROLLOVER_GAS_LIMIT=300000`, `SNAPSHOT_GAS_LIMIT=500000`, `CHAIN_ID=1338` [aggregator.js:11–25].

## Startup / state file / DRY_RUN

**Startup:** `loadConfig` → `createState` → `loadPersistedState` → MQTT connect → intervals: evaluate, snapshot, save(10s); live: `initChain`, poll, resume breach/rollover [main/start].

**State JSON schema** (`STATE_DIR/<SECTOR_ID>.json`) [saveState:1009–1028]:

```json
{
  "dayIndex": 0,
  "dayLengthSeconds": 600,
  "dayOffsetSeconds": 0,
  "dayShift": 0,
  "dailyVolumeUsed": 0.0,
  "locked": false,
  "closeCause": 0,
  "chainLogged": false,
  "chainClosedSeen": false,
  "pendingBreach": null
}
```

`pendingBreach` when set: `{ upstream, downstream, deltaQ, volume, quota }` scaled ints.

**Recovery:** same day restores volume/lock/pending; older day zeros volume, may set `needsRollover`, carries leak lock; unreadable file → fresh [loadPersistedState:236–288]. On MQTT connect while locked: re-publish CLOSE + zeros [wireMqtt:304–308].

**DRY_RUN:** no RPC; rollover/opens local for quota; breach/snapshot logged only [start:81–86], [triggerBreach:533–535].

## Failure handling

| Failure | Detection | Response | Retry / backoff | User-visible |
| --- | --- | --- | --- | --- |
| MQTT disconnect | mqtt `error` / reconnect | client reconnect; on connect re-CLOSE if locked | mqtt client default + log | UI bridge `mqtt:false`; stale risk |
| RPC down | poll/read catch | `.env` fallback once-logged; breach keeps retrying | breach 5s→60s doubling; rollover 60s | Valve stays closed locally; UI RPC unreachable |
| Tx revert | `submitOnce` reverted | breach: clear track, retry forever; snapshot: log, no retry; rollover: re-check day | same | Logs; lock unchanged |
| Tx timeout | no receipt in 60s | status `pending`; breach retries | CONFIRM 60s; poll receipt every 2s | Delayed chain audit |
| Stale/missing sensor | age > STALE / never seen | warmup skip; stale: reset breachCount, **no leak close**; quota still checked | — | `[WARMUP]` / `[SENSOR_STALE]`; UI stale glyphs |
| Invalid payload | JSON/type/range | drop `[FILTERED]` | — | none |
| flow `<0` or `≥500` | onFlowMessage | drop | — | none |
| Duplicate breach | `if (state.locked) return` | ignore | — | log already locked |
| Day rollover race | read `quotaDay` before/after send | skip if already advanced; retry 15s if clock skew | 15s / 60s | quota reopen only after confirm |

## Zero flows after close + volume rules

**Why zeros:** After CLOSE, `zeroFlowSensors` + `publishFlowZeros` so dashboard/sim stop showing waterfall; while locked, inbound flows forced to 0 and volume stops growing [triggerBreach:522–524], [onFlowMessage:401–407], [evaluate:443–444].

**Volume:** On upstream tick only: `dailyVolumeUsed += (cleaned/60)*dt` with `dt` capped to `STALE_AFTER_SEC`; first reading adds 0 [onFlowMessage:416–425].

## Latency arithmetic (from defaults)

**Worst-case leak detection (local):**  
`EVAL_INTERVAL_SEC × BREACH_CONSECUTIVE = 2 × 2 = 4 s` of consecutive ticks with `deltaQ > leakThreshold`, plus up to one interval of alignment ≈ **4–6 s**, plus MQTT hop (typically ≪1 s on localhost). Stale sensors **block** leak close (not add latency to a valid leak). Warm-up delays until both sensors seen.

**Worst-case close → chain confirmed:** MQTT CLOSE is immediate; then `updateSectorState` waits receipt up to `CONFIRM_TIMEOUT_MS=60s` per attempt; on failure backoff `5,10,20,40,60…` s. QBFT block period **2 s** [genesis]. Best case ~1–2 blocks (~2–4 s); pathological RPC outage → unbounded retries while valve already closed.

## `owner-reset.js`

| Item | Fact | Evidence |
| --- | --- | --- |
| Trigger | MQTT `OPEN_VALVE` without reasons `OWNER_RESET`/`DAILY_ROLLOVER` | owner-reset.js:140 |
| Condition | Chain `isValveClosed`; else no-op | handleReset:94–99 |
| Action | Owner `resetSector` legacy gas0; wait 60s | :101–108 |
| Multi-broker | A local + B/C Tailscale defaults `SECTOR_B_BROKER` / `SECTOR_C_BROKER` | :47–50 |
| `secure` mode | Only non-remote (A); B/C manual CLI | :43–54 |
| Failure | Log; `pending` cleared in finally; MQTT reconnect 5s | :109–131 |
| Queue | Serial owner nonce queue | :81–86 |

---

# D. Interface specifications

## MQTT topics

| Topic | Publisher | Subscriber | QoS | Retain | Payload schema | Example |
| --- | --- | --- | ---: | --- | --- | --- |
| `sensor/flow` | Node-RED/ESP32; aggregator (zeros) | aggregator, bridge | default 0 | false | `{ "node_id": string, "flow_rate": number }` L/min; accept `0≤rate<500` | `{"node_id":"Sector_C","flow_rate":20.0}` |
| `actuation/valve` | aggregator, gateway, Node-RED | aggregator, owner-reset, bridge | gateway pub qos1 | false | `{ "command":"CLOSE_VALVE"|"OPEN_VALVE", "reason"?: string }` | `{"command":"CLOSE_VALVE","reason":"ANOMALY_DETECTED"}` |
| `valves/{Sector_X}/command` | relay | valve-gateway | qos **1** | **false** | HMAC envelope (below) | see gateway |

Reasons used: `ANOMALY_DETECTED`, `QUOTA_EXCEEDED`, `OWNER_RESET`, `DAILY_ROLLOVER`, `UI_OPERATOR` [aggregator], [valve-gateway:103–106].

## Bridge WebSocket (`BRIDGE_PORT` default 8787)

| Type | Direction | Schema | Errors |
| --- | --- | --- | --- |
| `bridge.hello` | S→C | `{type, mqtt, topics, ts}` | — |
| `bridge.status` | S→C | `{type, mqtt, error?, ts}` | MQTT down |
| `mqtt` | S→C | `{type, topic, payload, ts}` | non-JSON → `{raw}` |
| `mqtt.publish` | C→S | `{type, topic, payload}` | **no auth** |
| `mqtt.published` | S→C | ack | — |
| `error` | S→C | `{type, message, ts}` | publish fail |

Web client reconnect after WS close: **3000 ms** [bridge.ts `ensureSocket` / `onclose`]. UI valve path uses HTTP relay, not `publishValve()` (dead helper) [hooks.ts], [bridge.ts:80].

[frontend/apps/bridge/src/index.js], [frontend/apps/web/src/lib/bridge.ts]

## Relay REST

| Endpoint | Request | Success | Errors | Notes |
| --- | --- | --- | --- | --- |
| `GET /health` | — | `{ok:true, block}` | **503** `{ok:false, error}` | RPC |
| `GET /auth/nonce?address=` | address | `{nonce, domain, chainId}` | **400** `invalid address` | nonce TTL **5 min**; prune 60s |
| `POST /auth/login` | `{message, signature}` SIWE | `{token, role, sector, expiresIn}` | **400** missing; **401** nonce/domain/sig; **500** `login failed` | one-time nonce |
| `POST /valve` | Bearer JWT; `{action, sector?}` | `{ok:true, nonce}` | **401** token; **403** not admin; **400** action/sector; **502** publish; rate limit | **10 / 60s** |

**CORS:** origins from `ALLOWED_ORIGIN` CSV (default `http://localhost:5173`); no-origin allowed; credentials false [relay:26–36].

**JWT:** HS256 (jsonwebtoken default with string secret); claims `sub`, `role`, `sector`; `expiresIn` = `JWT_TTL_SECONDS` default **900**; `issuer: hydroledger-relay`, `audience: hydroledger-web` [relay:186–190,218–221].

**SIWE checked:** nonce exists/unexpired/unused; domain in allowlist; `chainId` match; `siwe.verify`; nonce address match [relay:142–176].

**Nonce lifecycle:** `makeNonce` → map 5 min → delete + `usedNonce` on login; interval prune [relay:85–99,177–178].

## Valve-gateway HMAC

- **Canonical string:** `` `${sector}|${command}|${nonce}|${issuedAt}|${requestedBy.toLowerCase()}` `` [valve-gateway:58]; relay builds same without lowercasing requestedBy but stores lowercased address [relay:250–251].
- **Sig:** HMAC-SHA256 hex; timing-safe compare.
- **Envelope fields:** `sector`, `command`, `nonce`, `issuedAt`, `requestedBy`, `sig`.
- **Freshness:** `age > MAX_COMMAND_AGE_SECONDS` (default 60) or `age < -10` → reject `"stale or future timestamp"`.
- **Nonce store:** Map; prune age > 10 min; cap size **1000** FIFO [valve-gateway:24–33].
- **Reject:** log warn; no publish. Accept → `{command, reason:"UI_OPERATOR"}` on `actuation/valve` qos1.

## Smart contract ABI (external/public)

### WaterQuotaRegistry

| Function | Params | Access | Reverts | State / events |
| --- | --- | --- | --- | --- |
| `constructor` | `dayLengthSeconds_` | — | `DayLengthMustBePositive` | sets owner, immutable day length |
| `addSector` | `bytes32 id, uint256 quota` | onlyOwner | ZeroSectorId, SectorAlreadyExists, QuotaMustBePositive | creates open sector; `SectorAdded` |
| `setSectorQuota` | `id, newQuota` | onlyOwner | SectorUnknown, QuotaMustBePositive | `QuotaChanged` |
| `setLeakThreshold` | `uint256 v` | onlyOwner | ThresholdMustBePositive | `LeakThresholdChanged` |
| `setDayOffsetSeconds` | `uint256 v` | onlyOwner | DayOffsetTooLarge | `DayOffsetChanged` |
| `addReporter` | `address r, bytes32 id` | onlyOwner | SectorUnknown, ZeroAddress, AlreadyReporter | `ReporterAdded` |
| `removeReporter` | `address r` | onlyOwner | NotAReporter | `ReporterRemoved` |
| `transferOwnership` | `address n` | onlyOwner | ZeroAddress | `OwnershipTransferred` |
| `updateSectorState` | `id, up, down, deltaQ(ignored), volume, quota(ignored)` | reporter for sector | SectorUnknown, ReporterSectorMismatch | writes flows; may close; `SectorAlert` on open→closed |
| `advanceDay` | — | onlyOwner | — | `manualDayShift++`; `DayAdvanced` |
| `rolloverQuotaDay` | `bytes32 id` | owner or sector reporter | SectorUnknown, ReporterSectorMismatch, RolloverNotDue | zero volume; reopen if cause==2; `DailyRollover` |
| `resetSector` | `bytes32 id` | onlyOwner | SectorUnknown | open, zero volume/cause; `SectorReset` |
| `currentDay` | view | — | — | `(ts+offset)/dayLength + manualDayShift` |
| `isReporter` | `address` view | — | — | bool |

**Scaling:** flows/volumes/quotas/threshold stored as **integers ×100**. Default `leakThreshold=500` ⇒ 5.0 L/min. Telemetry rejects flow fields `> 50000` (500 L/min ×100). Registry `updateSectorState` has **no** `FlowOutOfRange` cap (uncapped on registry) [WaterQuotaRegistry.sol:142–176]. Comparisons use strict `>` (equal threshold does not close).

### WaterTelemetryLog

| Function | Params | Access | Reverts | Effects |
| --- | --- | --- | --- | --- |
| `constructor` | `registry_, minIntervalSeconds_` | — | ZeroRegistry | — |
| `recordSnapshot` | `sectorId, up, down, deltaQ, volume` | bound reporter | NotSectorReporter, TooSoon, FlowOutOfRange | latest + count; `SnapshotRecorded` |
| `setMinInterval` | `uint256 v` | registry owner | NotRegistryOwner | updates interval |

### Events

| Event | Indexed | Other fields |
| --- | --- | --- |
| `SectorAlert` | `sectorId` | `reason` string, `timestamp` |
| `SectorAdded` | `sectorId` | `quotaLimit` |
| `SectorReset` | `sectorId`, `by` | `timestamp` |
| `DailyRollover` | `sectorId` | `dayIndex`, `valveReopened`, `timestamp` |
| `QuotaChanged` | `sectorId` | `oldQuota`, `newQuota`, `timestamp` |
| `LeakThresholdChanged` | — | `oldValue`, `newValue` |
| `DayOffsetChanged` | — | `oldValue`, `newValue` |
| `DayAdvanced` | `by` | `newDayIndex`, `manualDayShift` |
| `ReporterAdded` / `Removed` | `reporter`, `sectorId` | — |
| `OwnershipTransferred` | `previousOwner`, `newOwner` | — |
| `SnapshotRecorded` | `sectorId` | `up`, `down`, `deltaQ`, `dailyVolumeUsed`, `timestamp` |

---

# E. Frontend deep-dive

## Routes / pages

| Path | Page | Purpose / layout | Components |
| --- | --- | --- | --- |
| `/` | OverviewPage | KPIs, topology, alerts, chart, quotas, events | KpiStrip, TopologyMap, AlertsPanel, LiveFlowChart, QuotaBars, EventsFeed |
| `/flow` | FlowPage | Per-sector flow cards | Card + formatLpm |
| `/alerts` | AlertsPage | Full alerts + Isolate/Open + details modal | AlertsPanel, Modal |
| `/quotas` | QuotasPage | Quota usage | QuotaBars |
| `/ledger` | LedgerPage | Snapshots/events + Verify | DataTable, VerifyModal |
| `/valves` | ValvesPage | Valve status + Open confirm | Card, Modal, Chip |
| `/reports` | ReportsPage | CSV export | Card, Button |
| `/admin` | AdminPage | Read-only chain config | Card, Chip |
| `*` | Navigate `/` | — | — |
| `/public` | **NOT FOUND** | — | — |

Shell: `AppShell` = `TopBar` + `Sidebar` + `<Outlet />`; `WalletBootstrap` at router root. **`CriticalBanner` is not mounted** [AppShell.tsx], [router.tsx].

## Metrics (representative)

| Label | Formula / source | Unit | Refresh | Format | Glyph / color |
| --- | --- | --- | --- | --- | --- |
| Upstream (KPI) | **mean** `Σ upstreamFlowLpm / n_sectors` (not sum) [liveStore.ts:280–289] | L/min | chain 1s; chart 1s | `toFixed(1)` | — |
| Downstream (KPI) | **sum** of `downstreamFlowLpm` | L/min | same | same | — |
| ΔQ loss | **sum** of per-sector `deltaQLpm` | L/min | same | same | warning if `> leakThreshold` [KpiStrip:10] |
| Active alerts | count active | count | 1s | int | hazard if critical>0 |
| Sectors online | online/total | — | 1s | — | valve closed chip |
| Sector card ΔQ | chain/MQTT | L/min | 1s | 1 decimal | critical if leaking+closed; warning if leaking open; stale/offline [TopologyMap:40–48] |
| Quota bars | `(used/limit)*100` | L / % | 1s | `%` 0 dec; volumes rounded | warn if `pct >= 90` or `closeCause===2`; hazard/“Quota Exceeded” at ≥100% or cause 2 [QuotaBars.tsx] |
| ε Admin | `chain.leakThresholdLpm` | L/min | 1s | 1 decimal | — |

`formatLpm` default 1 decimal [format.ts:3–4]. `CHAIN_POLL_MS=1000`, `CHART_SAMPLE_MS=1000`, chart EMA α=0.4 [liveStore.ts:40–44].

## Alerts from chain

| Rule | Severity | ID | De-dup | Ack |
| --- | --- | --- | --- | --- |
| `SectorAlert` logs last 30 of last 5000 blocks | `ANOMALY_DETECTED`→**critical**; else **warning** | `${txHash}-${log.index}` | — | client `acknowledgedAlertIds` (session store only) |
| Valve closed cause 1 without log | critical synthetic | `local-leak-${sector}` | skip if log exists | same |
| Valve closed cause 2 without log | warning synthetic | `local-quota-${sector}` | skip if log exists | same |

[chain.ts:195–278], [session.ts:129–135]. Ack does **not** clear chain.

## Actions

| UI | Confirm | Validation | Sent | Feedback |
| --- | --- | --- | --- | --- |
| Connect Wallet | MetaMask | SIWE via relay | `/auth/*` | role admin/citizen |
| Acknowledge | none | `action:alert:acknowledge` | local store | hide on overview |
| Isolate / CLOSE | AlertsPanel | `action:valve:isolate` | `POST /valve` CLOSE | errors throw |
| Open (Valves) | Modal confirm | local sector + closed | `POST /valve` OPEN | awaitingOwnerReset banner |
| Verify | button | sector select | RPC read | exact strings below |
| Download CSV | none | data present | blob download | `CSV downloaded.` |

## UI states

| State | Behavior |
| --- | --- |
| Loading | `Skeleton` |
| Empty | i18n `empty.default` / panels |
| RPC down | `chainConnected` false; sectors offline; Admin chip “RPC unreachable”; Verify `◆ Cannot reach chain RPC` |
| Bridge down | `bridge.status mqtt:false`; local MQTT metrics stale |
| Stale data | sector `status` stale/offline; `NODE_STALE_SEC=10`, remote `REMOTE_FLOW_STALE_SEC=300` |
| Wrong network | SIWE chainId mismatch → login 401; no dedicated UI network switch beyond copy |
| JWT expiry | `readRelaySession` returns null if `Date.now() >= expiresAt`; valve calls throw `Login expired. Reconnect wallet.` — **no proactive logout timer** [relay.ts:26–27,105–108] |

## Permission matrix

| Permission | citizen | admin | Used by UI? |
| --- | --- | --- | --- |
| `view:overview/flow/alerts/quotas/ledger/reports` | ✓ | ✓ | routes + nav |
| `view:alerts:full` | ✗ | ✓ | **UNUSED** (declared only) |
| `view:valves` / `view:admin` | ✗ | ✓ | routes |
| `action:valve:isolate` | ✗ | ✓ | Alerts/Valves buttons |
| `action:valve:override` | ✗ | ✓ | **UNUSED** |
| `action:report:generate` | ✗ | ✓ | **UNUSED** (CSV ungated beyond route) |
| `action:admin:configure` | ✗ | ✓ | **UNUSED** (Admin read-only) |
| `action:alert:acknowledge` | ✗ | ✓ | Overview ack |

[roles.ts]

## Nav per role

- **citizen:** Overview, Live Flow, Alerts, Quotas, Ledger, Reports  
- **admin:** + Valves, Admin  
[Sidebar + `visibleNavRoutes`]

## Session

Connect → SIWE → JWT in `sessionStorage` key `hydroledger.relaySession`. Hydrate checks MetaMask account match. `accountsChanged` clears session if mismatch [session.ts:138–160]. Disconnect → citizen. Default role citizen; hardcoded initial `blockNumber: 1_842_901` placeholder until poll [session.ts:53] **[MOCKED/SIMULATED]** initial.

## VerifyModal steps / wording

1. Copy: “Reads WaterQuotaRegistry.sectorRegistry via Besu RPC. This backend has no Merkle batches.”  
2. Select sector → Verify.  
3. Success: `` `✓ On-chain ${sectorId}: up=${…} ΔQ=${…} valve=${CLOSED|OPEN}` ``  
4. Fail: `◆ Cannot reach chain RPC` or `◆ ${error}`  
[VerifyModal.tsx], [chain.ts:327–341]

## Reports CSV

- Columns: `section,key,value`  
- Rows: kpi `upstream_avg`, `delta_q_sum`; sector `id → downstream,deltaQ,isValveClosed`; alert `id,title`  
- Filename: `hydroledger-report-${Date.now()}.csv`  
- Scope: **current in-memory dashboard snapshot only** [ReportsPage.tsx:9–26]

## Topology / charts

- TopologyMap: 3 sector cards; local selectable; shows up/down L/min + valve chip; glyph from status/ΔQ/threshold.  
- LiveFlowChart: uPlot series filtered to local sector; threshold ref for y-scale (`max(threshold*2,10)`); Overview passes `showThreshold={false}`.

## Responsive / a11y / theme / i18n

- Breakpoints used: `sm:`, `md:`, `xl:`, `lg:inline` (ScenarioSwitcher) [tailwind + components].  
- aria: sidebar Primary/collapse, notifications, StatusGlyph `role=img`, Modal `aria-modal`, KpiStrip `aria-live=polite`. (`CriticalBanner` defines `aria-live=assertive` but is unused.)
- Wrong-network UI: **NOT FOUND** (`chainChanged` listener absent; i18n `topbar.switchNetwork` unused).
- Disconnect confirm copy: `Disconnect wallet and return to citizen (read-only) view?` [TopBar.tsx].  
- Tokens: `--bg #0a0a0a`, `--surface #161616`, `--border #2a2a2a`, `--text #fff`, `--text-2 #a0a0a0`, `--accent #ffc400`, fonts Instrument Sans / DM Mono [tokens.css], [tailwind.config.js].  
- i18n: English map only Phase 1 [i18n.ts].  
- `prefers-reduced-motion` respected [tokens.css].

## Component tree (folder-level) / dead code

```
apps/web/src/
  app/router.tsx
  components/shell/{AppShell,Sidebar,TopBar,Logo,RequireRole,WalletBootstrap,ScenarioSwitcher} (+ unused CriticalBanner)
  components/ui/{Button,Card,Chip,DataTable,Modal,Skeleton,StatusGlyph,index} (+ unused Tooltip)
  features/{overview/*,flow,alerts,quotas,ledger,valves,reports,admin,placeholder}
  data/{hooks,liveStore} lib/{abis,bridge,chain,format,i18n,localSector,relay,wallet} store/session
```

**Unused / dead (no router/page imports):** `CriticalBanner.tsx`, `IntegrityPanel.tsx`, `PlaceholderPage.tsx`, `Tooltip.tsx` (exported from ui index only), `publishValve` in bridge.ts; permissions listed unused above; `useCitizenDashboard` exported but no page import (hook file still wires citizen query data). Cross-check from [frontend deep-dive](363a0fd0-1754-425f-8ef4-7589f3bc9eb8).

## Mock / hard-coded UI

- Live-only (no mocks folder) **[IMPLEMENTED]** live path  
- Merkle helpers demo-only in shared package **[MOCKED/SIMULATED]**  
- ScenarioSwitcher displays static `LIVE` (not a scenario switch)  
- session initial blockNumber `1842901` placeholder  
- Default quotas 5000 in offline sector stubs [chain.ts:310]

---

# F. Security deep-dive

## Attack surfaces

| Surface | Protections present | Gaps |
| --- | --- | --- |
| MQTT broker | Optional password/ACL docs; default anon `0.0.0.0:1883` | Anyone on reachability can pub/sub; no TLS in default |
| Bridge WS | none | Unauthenticated `mqtt.publish` |
| Relay API | CORS allowlist, SIWE, JWT, valve rate 10/min, admin role | `/health` public; citizens get JWT too; body 50kb |
| Valve-gateway | HMAC, skew, replay nonce map | Shared secret; MQTT path must be reachable |
| Besu RPC | host bind default `127.0.0.1`; CORS all / allowlist `*` inside container | ADMIN/TXPOOL APIs enabled; gasPrice 0 |
| Browser | RBAC nav; MetaMask SIWE | Chain reads public; ack client-only |
| Aggregator keys | env/keystore; not validator keys | Compromised reporter can under-report volume (docs) |
| State files | local disk `STATE_DIR` | No integrity MAC; gitignored |

## Besu

- APIs: `ETH,NET,WEB3,QBFT,ADMIN,TXPOOL`  
- `--rpc-http-cors-origins=all --host-allowlist=*`  
- RPC published `${RPC_BIND:-127.0.0.1}:8545/8546`  
- Image `hyperledger/besu:latest` **unpinned**  
- Validator keys in `besu-net/nodeN/key` gitignored  
- Permissioning beyond QBFT validators: **NOT FOUND** extra ACL files  

## Secrets handling

| Service | Load | Store | Placeholder behavior |
| --- | --- | --- | --- |
| Aggregator | `PRIVATE_KEY` or keystore | `middleware/.env` (secret exists — not printed) | fail if missing live |
| Owner-reset | `OWNER_PRIVATE_KEY` from `hydro-contracts/.env` | same | exit 1 if missing |
| Relay/gateway | env or `scripts/localSecrets.js` → repo-root `.local-secrets.json` | gitignored | placeholders `change-me` / `change-me-too` auto-generate JWT_SECRET + COMMAND_HMAC_SECRET |
| Frontend | no private keys; VITE addresses public | `.env` | — |

## JWT / HMAC / SIWE properties

- JWT HS256, 900s, iss/aud checked; secret local.  
- Weaknesses: HS256 shared secret; no refresh token; expiry only checked on read/valve; SIWE message built client-side must match domain allowlist.  
- HMAC: no key rotation; relay and gateway must share secret; canonical string includes plaintext sector/command.

## Input validation

Covered in §C/D contracts (custom errors), aggregator filter, relay schemas, gateway verifyEnvelope.

## Dependency audits (executed 2026-11-29)

| Package root | Command | Result summary |
| --- | --- | --- |
| `hydro-contracts` | `npm audit --json` | info0 low**20** moderate**9** high**7** critical**0** total**36** |
| `frontend` | `pnpm audit` / npm-style | **0** total (also CI `pnpm audit --audit-level=high` continue-on-error) |
| `relay` | `npm audit --json` | **0** |
| `valve-gateway` | `npm audit --json` | **0** |
| `middleware` | `npm audit --json` | **0** |

## Hard-coded addresses / IPs / credentials — file paths only

Paths containing committed addresses, Tailscale IP defaults, or env templates (secrets not printed):  
`hydro-contracts/deployments/besu.json`, `frontend/.env.example`, `relay/.env.example`, `frontend/packages/shared/src/constants.ts`, `Instructions.md`, `blockchain/README.md`, `middleware/owner-reset.js`, `broker/mosquitto.conf` (commented examples), local `.env` files (gitignored; **secrets exist**).

## Attack-simulation / security tests

**NOT FOUND IN REPO** (no attack scripts; no security test suite beyond normal unit tests).

---

# G. Executed evidence

## Command log

| Command | Tool versions | Date | Result |
| --- | --- | --- | --- |
| `npm test` in `hydro-contracts/` | Hardhat 2.29.2, Node 24.14.0 | 2026-11-29 | **31 passing** (~1s); gas reporter table printed |
| `npx hardhat coverage` | same | 2026-11-29 | Stmts/Lines/Funcs **100%**; Branch **91.67%** (Registry 91.18%, Telemetry 93.75%); artifacts **deleted** after |
| `pnpm test` in `frontend/` | pnpm 9.15.9, vitest 2.1.x | 2026-11-29 | shared 6 + web 8 = **14 passed** |
| `pnpm lint` | eslint | 2026-11-29 | **exit 0** |
| `pnpm typecheck` | tsc 5.7.x | 2026-11-29 | **exit 0** |
| `pnpm build` | vite 5 | 2026-11-29 | **exit 0**; web bundle ~574 kB; `dist/` deleted after |
| Audits | see §F | 2026-11-29 | recorded |
| Aggregator DRY_RUN start 2.5s | node | 2026-11-29 | Config OK; `[WARMUP]`; MQTT `ECONNREFUSED` (broker down) — expected |
| Middleware/relay/gateway unit tests | — | — | **none** (`middleware` npm test placeholder exits 1) |

### Gas report (Hardhat test run averages)

| Method | Min | Max | Avg | #calls |
| --- | ---: | ---: | ---: | ---: |
| `updateSectorState` | 63564 | 169363 | 129913 | 21 |
| `recordSnapshot` | 62980 | 165724 | 136297 | 7 |
| `rolloverQuotaDay` | 41991 | 46356 | 43787 | 8 |
| `resetSector` | — | — | 38372 | 2 |
| `addSector` | — | — | 120920 | 58 |

## Every test case name + what it proves

### WaterQuotaRegistry (`registry.test.js`)

| Test | Proves |
| --- | --- |
| sets the deployer as owner | owner = deployer |
| lets only the owner call admin functions | onlyOwner gates |
| rejects a reporter writing another sector… | ReporterSectorMismatch / unknown |
| allows several reporters on one sector… | multi-reporter binding |
| stores a safe deltaQ of 0 when downstream… | ignore passed deltaQ; floor 0 |
| ignores the passed quota… | stored quota wins |
| closes for ANOMALY_DETECTED when… | leak close + alert |
| does not close when computed deltaQ equals… | strict `>` threshold |
| lets a leak take precedence over a quota breach | cause 1 wins |
| emits SectorAlert only on the open-to-closed transition | no re-alert |
| does not open a closed valve on a later normal update | sticky close |
| keeps a quota cause when a later update would have been a leak | cause sticky |
| resetSector opens a leak closure and clears volume | owner reopen |
| reverts rollover on the same day | RolloverNotDue |
| reopens a quota closure on rollover and leaves a leak closure shut | cause 2 vs 1 |
| applies quota and leak-threshold changes on the next update | admin knobs |
| blocks writes after removeReporter | removal works |
| rejects bad sector, quota, threshold, offset, and reporter arguments | validation errors |
| transfers ownership | OwnershipTransferred |
| starts a new day every dayLengthSeconds | clock |
| rejects a zero day length at deploy | constructor guard |
| lets only the owner advance the day | advanceDay ACL |
| advanceDay makes a rollover due at once… | manual shift |
| advanceDay still lets the natural clock move on afterwards | combined clock |
| shifts currentDay with dayOffsetSeconds | offset |
| does not emit PUSH0 in the executable bytecode | London/Besu bytecode |

### WaterTelemetryLog

| Test | Proves |
| --- | --- |
| records a snapshot for the sector reporter | happy path |
| reverts with TooSoon… | min interval |
| rejects flow values above 50000… | FlowOutOfRange; large volume OK |
| rejects a reporter writing a different sector | NotSectorReporter |
| lets only the registry owner change the minimum interval | setMinInterval ACL |

### Frontend

| Module | Tests | Prove |
| --- | --- | --- |
| roles | citizen/admin permission sets | RBAC map |
| merkle | build/verify + tamper fail | demo FNV only |
| scale | ×100 round-trip; close cause labels | encoding |
| format | Lpm 1dp; hash truncate; relative time; percent | formatters |
| StatusGlyph | accessible label; warning | a11y glyph |
| Sidebar | hide/show valves+admin by role | nav gating |

## Behavior ↔ test coverage (sample)

| Behavior | Test | Covered? |
| --- | --- | --- |
| On-chain leak/quota close rules | registry tests | yes |
| Aggregator EMA / MQTT close-first | — | **NO** |
| owner-reset multi-broker | — | **NO** |
| Relay SIWE/JWT/HMAC | — | **NO** |
| Valve-gateway verify | — | **NO** |
| UI Isolate→relay | — | **NO** |
| VerifyModal wording | — | **NO** |
| CSV export | — | **NO** |
| Role nav gating | Sidebar + roles tests | yes |
| Merkle live anchoring | — | N/A removed |

**Behaviors with NO automated test:** entire middleware/relay/gateway/bridge; most UI pages; integration leak→chain→UI.

---

# H. Candidate requirements extracted from code

| ID | The system shall… | Parameter | Evidence | Status | Test |
| --- | --- | --- | --- | --- | --- |
| **Telemetry** | | | | | |
| RC-001 | Accept MQTT flow JSON with `node_id` and numeric `flow_rate` in `[0,500)` | range | aggregator `onFlowMessage` | IMPLEMENTED | NONE |
| RC-002 | Smooth flows with EMA α=0.7 | 0.7 | `ALPHA` | IMPLEMENTED | NONE |
| RC-003 | Publish sim flows every 2 s per sensor when Node-RED active | 2 s | simulation README / flows `repeat:2` | MOCKED | NONE |
| **Detection** | | | | | |
| RC-010 | Compute ΔQ = upstream − Σ downstream | — | `evaluate` | IMPLEMENTED | NONE (chain recomputes) |
| RC-011 | Close for leak if ΔQ > ε for N consecutive eval ticks | ε default 5 L/min; N=2; tick=2s | loadConfig/evaluate | IMPLEMENTED | NONE |
| RC-012 | Close for quota if volume > quota (no debounce) | quota default 5000 L | evaluate | IMPLEMENTED | registry tests (on-chain) |
| RC-013 | Prefer leak over quota | — | evaluate + contract | IMPLEMENTED | registry test |
| RC-014 | Not close for leak while any required sensor stale | STALE_AFTER_SEC=10 | evaluate | IMPLEMENTED | NONE |
| **Quota** | | | | | |
| RC-020 | Integrate volume `(cleaned/60)*dt` capped by stale | — | onFlowMessage | IMPLEMENTED | NONE |
| RC-021 | Use day length 600 s demo clock | 600 | deployments + contract | IMPLEMENTED | registry day tests |
| RC-022 | Reopen quota closures on rollover; keep leak closures | cause 2 vs 1 | rolloverQuotaDay | IMPLEMENTED | registry test |
| **Valve** | | | | | |
| RC-030 | Publish CLOSE_VALVE before chain write | close-first | triggerBreach | IMPLEMENTED | NONE |
| RC-031 | Force zero flows after close | — | publishFlowZeros | IMPLEMENTED | NONE |
| RC-032 | Keep local lock until chain open after manual OPEN | — | onValveMessage | IMPLEMENTED | NONE |
| RC-033 | Admin valve cmds via HMAC MQTT envelope | age≤60s; rate 10/min | relay+gateway | IMPLEMENTED | NONE |
| **Chain** | | | | | |
| RC-040 | Persist sector state via `updateSectorState` ×100 ints | scale 100 | contracts+aggregator | IMPLEMENTED | registry |
| RC-041 | Record snapshots ≥ minInterval 210s; aggregator ~4 min | 210 / 4 | deployments; SNAPSHOT_INTERVAL_MIN | IMPLEMENTED | telemetry |
| RC-042 | Owner-only resetSector | — | contract | IMPLEMENTED | registry |
| **AuthZ** | | | | | |
| RC-050 | Authenticate admins via SIWE→JWT | TTL 900s | relay | IMPLEMENTED | NONE |
| RC-051 | Gate valves/admin UI to admin role | roles | roles.ts | IMPLEMENTED | roles/Sidebar |
| **Dashboard / reports / verify** | | | | | |
| RC-060 | Poll chain every 1 s for dashboard | 1000 ms | liveStore | IMPLEMENTED | NONE |
| RC-061 | Export CSV snapshot | filename pattern | ReportsPage | IMPLEMENTED | NONE |
| RC-062 | Verify modal reads registry; states no Merkle | copy exact | VerifyModal | IMPLEMENTED | NONE |
| **Admin / simulation** | | | | | |
| RC-070 | Owner CLI set quota/reset/advance-day | liters CLI | admin scripts | IMPLEMENTED | NONE |
| RC-071 | Provide Node-RED sector flows | flows*.json | simulation | MOCKED | NONE |

### Candidate NFRs

| ID | NFR | Number source |
| --- | --- | --- |
| NFR-T1 | Leak detect bound ≈ 4 s | 2s×2 ticks |
| NFR-T2 | Block period 2 s; empty block 3600 s | genesis qbft |
| NFR-T3 | UI refresh 1 s | CHAIN_POLL_MS |
| NFR-G1 | Snapshot gasLimit 500000; rollover 300000 | aggregator constants |
| NFR-G2 | updateSectorState avg ~129913 gas (test) | §G |
| NFR-C1 | 3 of 4 validators for liveness | blockchain README |
| NFR-S1 | Valve rate limit 10/min | relay |
| NFR-S2 | JWT 900 s; HMAC age 60 s; nonce skew −10 s | env defaults |
| NFR-R1 | Breach confirm timeout 60 s; retry 5–60 s | aggregator |
| NFR-U1 | Node engines frontend `>=20`; CI Node 20 | package.json / ci.yml |

---

# I. Data model detail

## Aggregator state file

Exact keys listed in §C (`dayIndex`, day clock fields, `dailyVolumeUsed`, `locked`, `closeCause`, `chainLogged`, `chainClosedSeen`, `pendingBreach`).

## Solidity structs / mappings

- `SectorState`: up/down/deltaQ/volume/quota (×100), `isValveClosed`, `lastUpdated`  
- `sectorRegistry`, `sectorExists`, `reporterSector`, `closeCause`, `quotaDay`  
- Telemetry `Snapshot` + `latestSnapshot` + `snapshotCount`  
[WaterQuotaRegistry.sol], [WaterTelemetryLog.sol]

## Events dashboard reads

Primarily `SectorAlert` (last 30 / 5000 blocks) + live `sectorRegistry` / snapshots [chain.ts].

## Data volume estimate (default sim)

- MQTT: 2 sensors × 1 msg / 2 s = **60 msgs/min/sector** (= 1 Hz aggregate). Arithmetic: `2 * (60/2) = 60`.  
- Eval logs: 30 ticks/min (no extra MQTT).  
- Snapshots: 1 / 4 min = **15/hour/sector** = **360/day/sector**.  
- Rollover txs: 1 / 600 s = **6/hour/sector** = **144/day/sector**.  
- Breach txs: event-driven (0 when healthy).  
- UI chain polls: 1/s/browser.  
- Event growth: each close → ≥1 `SectorAlert`; each snapshot → 1 `SnapshotRecorded`.

## Retention / loss

- Chain: ledger permanent until chain reset/`docker compose down -v`.  
- Aggregator state: lost if file deleted; restart restores same-day lock/volume.  
- UI session: sessionStorage; ack set memory/session only.  
- MQTT: no broker persistence configured in conf.  
- Telemetry history: events only (latest mapping overwritten).

---

# J. Environment, dependencies and legal

| Item | Fact |
| --- | --- |
| Node | frontend `engines.node >=20`; CI Node **20**; middleware README “v18, v20 or newer”; evidence run used **24.14.0** |
| `.nvmrc` | **NOT FOUND IN REPO** |
| Docker image | `hyperledger/besu:latest` **unpinned** |
| Compose | besu-setup docker-compose; Docker version **NOT pinned in repo** |
| Mosquitto | docs “Eclipse Mosquitto 2.x” [mosquitto.conf comment] |
| Browserslist / Vite target | **NOT FOUND** explicit browserslist; Vite 5 defaults |
| Hardware min | **NOT FOUND** numeric; 3 laptops + Tailscale documented |
| Ports | 1883/1884, 8545/8546, 30303/30304, 5173, 8787, 4000 |
| Time sync | day clock uses wall/`block.timestamp`; rollover skew retry 15 s |

**License:** no root `LICENSE` file (**NOT FOUND**). Solidity `SPDX-License-Identifier: MIT`. `middleware/package.json` `"license":"ISC"`.  

**Dependency license summary (`npx license-checker --summary`, 2026-11-29):**  
- hydro-contracts tree: MIT 422, ISC 47, BSD variants, **MPL-2.0 6**, **LGPL-3.0 1** (copyleft flag), Apache-2.0 5, UNLICENSED 1, …  
- frontend tree: MIT 23, Apache-2.0 7, BSD-2-Clause 1, UNLICENSED 1.

**Personal data:** wallet addresses, SIWE messages, JWT `sub` address, MQTT `requestedBy`. No names/emails/phone in schemas scanned. **Beyond wallets: NOT FOUND.**

**Safety/ethics notes:** contract “never actuates hardware”; close-first valve protection; demo day 600 s; README/middleware warn not to use validator keys; gasless private chain demo warnings.

---

# K. Project history

- **Commit count:** 22 on `main` (at snapshot).  
- **Branches:** `main` (current), `frontend`, `remotes/origin/main`, `remotes/origin/frontend`. **Tags:** none.  

### Commits per author by top-level folder (approx counts from `git log`)

| Folder | Authors (count) | First → last |
| --- | --- | --- |
| blockchain | danyalAhmed4 2; Umer 2; Talal 2 | 2026-11-09 → 2026-11-29 |
| broker | Talal 4; danyal 2; Umer 1 | 2026-11-15 → 2026-11-29 |
| frontend | danyal 6; Talal 1 | 2026-11-24 → 2026-11-29 |
| hydro-contracts | Talal 4; danyal 2 | 2026-11-18 → 2026-11-29 |
| middleware | danyal 5; Talal 4; Umer 2 | 2026-11-15 → 2026-11-29 |
| relay / valve-gateway / scripts | danyal 1 each | 2026-11-29 |
| simulation | mixed 2 each | 2026-11-15 → 2026-11-27 |
| .github | danyal 1 | 2026-11-24 |

### 10 significant scope/architecture commits

| Hash | Date | Message |
| --- | --- | --- |
| `822f698` | 2026-11-09 | Refactor blockchain layout / Besu setup |
| `c83f1aa` | 2026-11-15 | Add MQTT aggregator + Node-RED sim |
| `a0345e7` | 2026-11-22 | Simulation + smart contracts integrated |
| `c2b3654` | 2026-11-23 | Zero-flow when closed; owner-reset secure mode |
| `aec0445` | 2026-11-24 | Frontend dashboard + zero-flow update |
| `a555f79` | 2026-11-25 | Live-only dashboard; chain-authoritative valves |
| `126a057` | 2026-11-27 | Restore root layout; frontend folder |
| `1e5dee7` | 2026-11-29 | READMEs + Instructions.md |
| `0154aa7` | 2026-11-29 | Citizen/admin session; valve open wait |
| `ed23ab6` | 2026-11-29 | SIWE relay/gateway + admin CLOSE path |

### Stale docs vs code

| Doc | Contradiction |
| --- | --- |
| `middleware/README.md` § OPEN_VALVE | Says clears lock locally; code waits for chain OPEN |
| Root `README.md` | Still mentions operator / wallet stub in places (Part 1 §17) vs citizen/admin SIWE |
| `broker/README.md` default bind | Documents loopback; local conf `0.0.0.0` |
| `frontend/apps/api/README.md` | Mentions `apps/web/src/mocks` — folder absent |
| `simulation/README.md` / flows naming | Still describes Sector_B patterns while `flows.json` content is Sector_C injectors (Part 1) |

---

# L. Needs human input

1. Public **Sector_A reporter address** for documentation (not in Instructions.md).  
2. Confirm whether evaluation Mosquitto bind is intentionally `0.0.0.0` anonymous.  
3. Whether MQTT/TLS is required for graded demo.  
4. ESP32/YF-S201 hardware inventory and firmware location (if any).  
5. Supervisor confirmation InfluxDB / StateHashAnchor / Merkle permanently out of scope.  
6. Target NFR acceptance numbers (max detection latency, concurrent users, gas budget).  
7. Module ownership for SRS chapter authorship.  
8. Evaluation-day environment (3 Tailscale laptops only vs other).  
9. Whether bridge unauthenticated `mqtt.publish` must be disabled.  
10. Whether unused permissions / dead components should be removed or kept reserved.  
11. Screenshots / UI acceptance media for SRS.  
12. Confirm Live Tailscale IPs for B/C brokers still match `owner-reset.js` defaults.  
13. Security testing / attack demo required for grading?  
14. Project license choice (no LICENSE file).  
15. Whether LGPL transitive dep in contracts toolchain is acceptable for submission.  
16. Citizen UX: keep reduced-nav vs dedicated `/public`.  
17. Pressure/blockage detection still desired later?

---

# Completeness checklist

| Section | Status | Note |
| --- | --- | --- |
| A | **COMPLETE** | Exact tests, validators, mosquitto, operator/public, reporters (A missing) |
| B | **COMPLETE** | Topology table, deploy calls, diagram, startup |
| C | **COMPLETE** | State machine, config, failures, latency math, owner-reset |
| D | **COMPLETE** | MQTT/WS/REST/HMAC/ABI/events |
| E | **COMPLETE** | Corrected KPI mean formula, quota 90% warn, dead CriticalBanner/Tooltip; bridge reconnect 3s |
| F | **COMPLETE** | Surfaces, Besu, secrets, audits, path-only secret scan |
| G | **COMPLETE** | Tests/gas/coverage/lint/typecheck/build executed; coverage artifacts deleted |
| H | **COMPLETE** | RC/NFR tables with evidence |
| I | **COMPLETE** | Schemas, volume arithmetic, retention |
| J | **COMPLETE** | Env/licenses/personal-data; Docker engine version not pinned in repo |
| K | **COMPLETE** | History, significant commits, stale docs |
| L | **COMPLETE** | Numbered human inputs |

---

*End of SRS_PROJECT_FACTS_PART2.md*
