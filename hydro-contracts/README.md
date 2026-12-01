# HydroLedger Contracts (`hydro-contracts/`)

Hardhat project for the two smart contracts that give the water network a tamper-proof audit trail on our private Besu chain (QBFT, chain ID 1338). It also holds the deploy script, the wallet generator and the owner/read-only admin scripts.

|Contract|Purpose|
|:--|:--|
|`WaterQuotaRegistry`|Per-sector state, alerts (`SectorAlert`), quotas, leak threshold, the quota-day clock, roles (one owner, reporter wallets bound to one sector each).|
|`WaterTelemetryLog`|Window **averages** (`SnapshotRecorded` / `latestSnapshot`) and point **readings** for graphs (`ReadingRecorded`). History lives in events. It reads reporters and the owner from the registry. Not connected to valve logic.|

A smart contract cannot talk to MQTT or to a valve. The **aggregator closes the valve physically**; the contract re-checks the thresholds on-chain, sets `isValveClosed` and emits `SectorAlert`, which is the audit record. **Closing a valve never waits for the chain. Reopening does.**

You use Hardhat only on **laptop A** (compile, test, deploy, owner admin). The aggregators never use Hardhat; they only need the deployed addresses. Laptops B and C can run the read-only scripts (section 4).

---

## 1. Layout

```text
hydro-contracts/
  contracts/WaterQuotaRegistry.sol    contracts/WaterTelemetryLog.sol
  test/registry.test.js (26 tests)    test/telemetry.test.js (6 tests)
  scripts/make-wallets.js             scripts/deploy.js
  scripts/admin/common.js             shared loader and ABIs for the admin scripts
  scripts/admin/read-sector.js        scripts/admin/read-history.js      scripts/admin/check-rollover.js   (read only)
  scripts/admin/chain-query.js        block / alert / date / range / type queries as JSON           (read only)
  scripts/admin/set-quota.js          scripts/admin/reset-sector.js      scripts/admin/advance-day.js
  scripts/admin/add-reporter.js       scripts/admin/set-min-interval.js                                    (owner only)
  deployments/besu.json               (written by deploy.js, holds no secrets)
  hardhat.config.js  package.json  package-lock.json  .env.example
```

Created locally and never committed (the root `.gitignore` covers them; this folder has no `.gitignore` of its own): `.env` (owner key), `wallets.local.json` (all four keys), `node_modules/`, `artifacts/`, `cache/`.

`package.json` scripts: `npm run compile` (`hardhat compile`), `npm test` (`hardhat test`) and `npm run advance-day`. Dependencies are `ethers` and `dotenv`; `hardhat` and `@nomicfoundation/hardhat-toolbox` are dev dependencies.

Solidity `0.8.24`, optimizer on (200 runs), `evmVersion: "london"` (the chain has `londonBlock: 0` and no later fork, so PUSH0 and similar opcodes would fail). No OpenZeppelin. A test checks the bytecode contains no PUSH0.

Hardhat networks: `hardhat` (in-process, used by the tests; hardfork london, zero base fee, no key needed) and `besu` (`RPC_URL`, default `http://127.0.0.1:8545`, chain ID 1338, account from `OWNER_PRIVATE_KEY`, `gasPrice: 0`). Only `deploy.js` runs through Hardhat with `--network besu`. The admin scripts are plain Node scripts that use `ethers` and `RPC_URL` directly, with legacy zero-gas transactions (`type: 0`, `gasPrice: 0`).

---

## 2. Wallets

An Ethereum wallet is a private key and its address. The contracts identify callers by **address only**.

|Wallet|Lives on|Purpose|
|:--|:--|:--|
|`owner`|Laptop A, `hydro-contracts/.env`|Deploys and administers: sectors, reporters, quota, threshold, reset, day advance, snapshot interval. **Back this key up.** Losing it means losing admin rights.|
|`reporterA`|Laptop A, `middleware/.env`|Writes `Sector_A` only|
|`reporterB`|Laptop B, `middleware/.env`|Writes `Sector_B` only|
|`reporterC`|Laptop C, `middleware/.env`|Writes `Sector_C` only|

- `node scripts/make-wallets.js` creates all four, prints each address and key with the file it belongs in, and writes them to `wallets.local.json`. Running it again creates four new wallets and overwrites that file.
- Gas is free (`zeroBaseFee`, `--min-gas-price=0`), so **wallets are never funded**.
- **Never** reuse `besu-net/nodeN/key`. Those are validator identities.
- If a reporter key leaks, the owner removes it on-chain. No chain rebuild is needed.
- The owner key is read only by the scripts in this folder and by `middleware/owner-reset.js`. The aggregator never holds it.

---

## 3. Runbook, laptop A (PowerShell)

```powershell
cd hydro-contracts
npm install
npx hardhat test                      # 31 tests (26 registry, 5 telemetry), must all pass
node scripts/make-wallets.js          # creates wallets.local.json (gitignored) and prints where each key goes
Copy-Item .env.example .env
```

Edit `.env`: put the **owner** key in `OWNER_PRIVATE_KEY` and the three reporter **addresses** (not keys) in `REPORTER_ADDRESS_A/B/C`.

|Variable|Default|Notes|
|:--|:--|:--|
|`OWNER_PRIVATE_KEY`|none|Required for deploy and every owner script. Read-only scripts do not need it|
|`RPC_URL`|`http://127.0.0.1:8545`|Laptop A's node1 is fine for deploy and admin. (The Sector_A aggregator uses `8546` instead, but that is `middleware/.env`, not this file)|
|`REPORTER_ADDRESS_A/B/C`|none (required)|Addresses, not keys. `deploy.js` stops if one is not a valid address|
|`INITIAL_QUOTA_LITERS_A/B/C`|`5000`|Litres per day. `deploy.js` stores it scaled x100|
|`MIN_SNAPSHOT_INTERVAL_SECONDS`|`100`|Minimum gap between two snapshot **windows** of one sector. Stays just under the aggregator's 2-minute period|
|`DAY_LENGTH_SECONDS`|`600`|One quota day lasts this long (a day passes every 10 minutes). **Fixed at deploy**; must be greater than 0|
|`CONTRACT_ADDRESS`, `TELEMETRY_CONTRACT_ADDRESS`|none|Optional. Only for a laptop that reads and has no `deployments/besu.json`. Same names as the aggregator's `.env`|

Then check the chain is healthy:

```powershell
cd ..\blockchain\chain-client; npm install          # first time only
node chain.js status                                # expect 4 validators and peers connected
cd ..\..\hydro-contracts
```

Deploy once:

```powershell
npx hardhat run scripts/deploy.js --network besu
```

`deploy.js` does this, with every transaction sent as legacy type 0 at `gasPrice: 0`:

1. Deploys `WaterQuotaRegistry(DAY_LENGTH_SECONDS)`. The leak threshold starts at the contract default, `500` (5.00 L/min).
2. For `Sector_A`, `Sector_B` and `Sector_C`: `addSector(id, quota)` (the id is `encodeBytes32String(name)`), then `addReporter(reporter, id)`.
3. Deploys `WaterTelemetryLog(registry, MIN_SNAPSHOT_INTERVAL_SECONDS)`.
4. Writes `deployments/besu.json` (`chainId`, `registry`, `telemetry`, `deployer`, `blockNumber`, `sectorIds`, `minSnapshotIntervalSeconds`, `dayLengthSeconds`).
5. Prints ready-to-paste lines for each laptop's `middleware/.env`: `RPC_URL` (laptop A `8546`, B and C `8545`), `CONTRACT_ADDRESS`, `TELEMETRY_CONTRACT_ADDRESS`, `SECTOR_ID` and a `PRIVATE_KEY` placeholder.

Copy the address lines into each laptop's `middleware/.env` (the remaining aggregator settings are in `../middleware/README.md`). Also set each laptop's `frontend/.env` `VITE_REGISTRY_ADDRESS` / `VITE_TELEMETRY_ADDRESS` to the same `registry` / `telemetry` values (see `../frontend/README.md`). Hand each reporter private key to its laptop by a private channel and delete the copies.

> Do **not** run the deploy twice. A second run creates a second, empty set of contracts that nobody uses, and overwrites `deployments/besu.json` with their addresses. `deploy.js` also hard-codes the three sectors; a fourth sector needs `addSector` and `addReporter` from a Hardhat console (section 4).

**Telemetry-only redeploy** (ABI change, keep the same registry / sectors / reporters):

```powershell
npx hardhat run scripts/redeploy-telemetry.js --network besu
```

That overwrites the `telemetry` field in `deployments/besu.json` and prints the new address. On **every** laptop you must then update:

1. `middleware/.env` → `TELEMETRY_CONTRACT_ADDRESS`
2. `frontend/.env` → `VITE_TELEMETRY_ADDRESS`

Restart each aggregator and each web dashboard afterward. If you update middleware but forget the frontend, remote sectors on the overview stay at **0 L/min** while MQTT on the local laptop still looks healthy.

---

## 4. Admin scripts

Run them from `hydro-contracts`. Owner scripts read `OWNER_PRIVATE_KEY` and `RPC_URL` from `.env`. Every script finds the contracts in `deployments/besu.json`, or, if that file is missing, in `CONTRACT_ADDRESS` and `TELEMETRY_CONTRACT_ADDRESS`. Sector names are `Sector_A`, `Sector_B`, `Sector_C`.

**Owner scripts (laptop A, need the owner key):**

```powershell
node scripts/admin/set-quota.js Sector_B 50                    # quota in litres; aggregators pick it up within ~30 s
node scripts/admin/reset-sector.js Sector_B                    # owner reopen (leak closures need this)
npm run advance-day                                            # start a new day now and roll every sector over
npm run advance-day -- Sector_B                                # same, only for the named sector(s)
npm run advance-day -- --day-only                              # only advance the chain day; the aggregators roll over by themselves
node scripts/admin/add-reporter.js Sector_B 0xReporterAddress  # bind a wallet to a sector
node scripts/admin/set-min-interval.js 100                     # minimum seconds between two snapshots of one sector
```

**Read-only scripts (any laptop, no key):**

```powershell
node scripts/admin/read-sector.js Sector_B                     # current state and raw events
node scripts/admin/read-history.js Sector_B                    # the same story in plain English
node scripts/admin/check-rollover.js Sector_B 0xReporterAddress # why is this reporter refused?
node scripts/admin/chain-query.js -block 270                   # one block as JSON (more queries in section 4.1)
```

- `advance-day.js` calls `advanceDay()` (owner only, adds one day to `currentDay()` through `manualDayShift`) and then `rolloverQuotaDay` for each sector (all sectors in `deployments/besu.json` unless you name some): volume resets and a **quota** closure reopens at once; a **leak** closure stays closed. The aggregators see the new day on their next poll, find the sector's stored day already current, and send nothing. If a rollover fails, the script keeps going and exits with an error at the end.
- `reset-sector.js` **does not touch MQTT**. The sector's aggregator notices the on-chain reopen on its next poll (up to `CHAIN_POLL_SEC`, default 30 s) and opens its own valve. For automatic resets from the Node-RED or dashboard button, run `middleware/owner-reset.js` on laptop A (see `../middleware/README.md`).
- `set-quota.js` takes litres (any positive number) and stores them x100.
- `add-reporter.js` binds the address to the sector. If the address is already bound to a sector it is removed from that sector first, so the script can also move a wallet. It does **not** remove other wallets already bound to the sector. To retire a leaked key, bind the new wallet with this script, then call `removeReporter(oldAddress)` from a Hardhat console.
- `set-min-interval.js` changes `WaterTelemetryLog.minIntervalSeconds` (a whole number of seconds, 0 or more). The aggregator's `SNAPSHOT_INTERVAL_MIN` (minutes) must stay at least as long, or snapshots are rejected with `TooSoon`.
- `read-sector.js` prints the valve state and close cause, the quota, the sector's stored quota day against the chain day (with the day length and manual shift), the last report stored in the registry (written only when a breach is reported, so it is not a live reading), the latest telemetry snapshot with the total count, and every `SectorAlert`, `SectorReset`, `DailyRollover` and `SnapshotRecorded` event of that sector from block 0.
- `read-history.js` walks every block from 0 and prints a plain-English history: a "Right now" header, then one group per telemetry snapshot with the blocks written after it (sector creation, alerts, resets, rollovers, quota changes, reporter changes, and the reporter's readings). Runs of reports sent while the valve was already closed are folded into one line. It scans the whole chain, so it takes longer as the chain grows. Times are shown in the local time zone.
- `check-rollover.js` takes the sector and a reporter address (the aggregator logs it as `[CHAIN] Reporter 0x...`). It prints whether the sector exists, which sector that reporter is bound to, the owner, the stored quota day against the chain day, the latest block time against the laptop clock, and the result of simulating `rolloverQuotaDay` as that reporter, including the revert name (`RolloverNotDue`, `ReporterSectorMismatch`, ...).
- `chain-query.js` looks things up by block, day, time range, alert or block type and prints JSON (for example an alert's blocks from its snapshot to the valve reopening, or how long an alert took to be resolved). It has its own section, **4.1**, with every command and the output format.

**Reading from laptop B or C.** The read-only scripts need only `ethers` and `dotenv`. Copy `hydro-contracts` there, run `npm install --omit=dev` (this keeps Hardhat out), and create a `.env` that contains just `RPC_URL=http://127.0.0.1:8545` (no keys; with no owner key, `owner-reset.js` cannot start on that laptop either). Then either copy `deployments/besu.json` from laptop A or put `CONTRACT_ADDRESS` and `TELEMETRY_CONTRACT_ADDRESS` in `.env`. On laptop A use `8545` (node1) or `8546` (node2).

**No script by design:** `addSector`, `setLeakThreshold`, `setDayOffsetSeconds`, `removeReporter`, `transferOwnership`. Call them from a short Hardhat console session on laptop A, for example:

```powershell
npx hardhat console --network besu
> const reg = await ethers.getContractAt("WaterQuotaRegistry", "<registry address from deployments/besu.json>")
> await (await reg.setLeakThreshold(700)).wait()      // 7.00 L/min, scaled x100
```

---

## 4.1 Chain query tool (`chain-query.js`)

`scripts/admin/chain-query.js` answers questions about what is on the chain, block by block. It is **read only**: it needs no owner key and changes nothing. It prints JSON on stdout (progress and the node it used go to stderr, so `> result.json` stays clean).

**Dashboard.** The Ledger page (`/ledger`) runs the same six queries through the relay: `GET/POST http://127.0.0.1:4000/chain-query` with the same flag names (`block`, `date`, `alert`, `time`, `range`, `type`, `sector`, …). Start the relay (`cd relay; npm start`) alongside the web app.

### Setup

Nothing new to install. It uses the `ethers` and `dotenv` that the other admin scripts already use, `RPC_URL` from `.env`, and the addresses in `deployments/besu.json` (or `CONTRACT_ADDRESS` and `TELEMETRY_CONTRACT_ADDRESS`). Run it from `hydro-contracts`. It works on laptop B and C too, with the same minimal setup as the other read-only scripts (see "Reading from laptop B or C" above). Make sure your node is in sync first (`node chain.js status` in `blockchain\chain-client`), otherwise recent blocks are missing from the answers.

```powershell
cd hydro-contracts
node scripts/admin/chain-query.js -help
```

### The six queries

|#|What you want|Command|
|:--|:--|:--|
|1|Everything in one block|`node scripts/admin/chain-query.js -block 270`|
|2|All blocks of one day for a sector|`node scripts/admin/chain-query.js -date "27 Nov 2026" -sector A`|
|3|An alert and everything around it|`node scripts/admin/chain-query.js -alert 159`|
|4|All blocks of a sector in a time range|`node scripts/admin/chain-query.js -range "23 Nov 2026 22:16:52, 24 Nov 2026 20:41:31" -sector A`|
|5|How long an alert took to be resolved|`node scripts/admin/chain-query.js -alert 159 -time`|
|6|Block numbers of one type|`node scripts/admin/chain-query.js -type alert` (also `-type normal`, `-type rollover`, ...)|

Options that apply to several queries:

|Option|Meaning|
|:--|:--|
|`-sector A`|Limit to one sector. `A`, `Sector_A` and `sector a` all mean `Sector_A`. Optional for `-date`, `-range` and `-type` (without it you get every sector). Only needed for `-alert` when one block holds alerts of two sectors|
|`-utc`|Read the dates you type as UTC. Without it they are read in this computer's time zone|
|`-verbose`|With `-type`: also print the full record of every matching block, not just the numbers|
|`-from "<time>" -to "<time>"`|Another way to write `-range`|
|`-help`|Print the short usage text|

**Dates.** Accepted forms: `"23 Nov 2026 22:16:52"`, `"2026-11-23 22:16:52"`, `"2026-11-23"`, or one with an explicit zone such as `"2026-11-27T13:46:44Z"`. A date without a zone is local time (or UTC with `-utc`). The output times (`detectedAt`) are always UTC. `-date` covers the whole local calendar day, from 00:00:00 to 23:59:59. `-range` includes both ends.

**PowerShell quoting.** Always put dates in quotes. Unquoted commas and parentheses are PowerShell syntax and will break the command. Quoted form: `-range "23 Nov 2026 22:16:52, 24 Nov 2026 20:41:31"`.

### What each query returns

**1. `-block 270`.** One object per event in the block. A block with a single event prints an object; a block with several (for example two sectors writing in the same block) prints an array; a block with no HydroLedger events prints `{ blockNumber, detectedAt, events: [], note }`. An alert looks like this:

```json
{
  "id": "0xe077345223034916c31f836e08a380019d331cdc46170fa655afed7e2d56f630-0",
  "reason": "ANOMALY_DETECTED",
  "severity": "critical",
  "title": "ANOMALY_DETECTED · Sector_A",
  "sectorId": "Sector_A",
  "detectedAt": "2026-11-27T13:46:44.000Z",
  "status": "active",
  "txHash": "0xe077345223034916c31f836e08a380019d331cdc46170fa655afed7e2d56f630",
  "blockNumber": 270
}
```

`id` is `txHash-logIndex`. `status` is `active` until a later valve reopening of that sector exists on the chain, then `resolved`. Blocks that are not alerts have the same fields (`status` is `recorded`, `severity` is `info`) plus a `details` object with the numbers (flows in L/min, volume in litres):

```json
{
  "id": "0x...-0",
  "reason": "SNAPSHOT_RECORDED",
  "severity": "info",
  "title": "SNAPSHOT_RECORDED · Sector_A",
  "sectorId": "Sector_A",
  "detectedAt": "2026-11-27T13:42:44.000Z",
  "status": "recorded",
  "txHash": "0x...",
  "blockNumber": 268,
  "details": { "upstreamLpm": 20, "downstreamLpm": 20, "deltaQLpm": 0, "dailyVolumeUsedL": 12.34 }
}
```

**2. and 4. `-date` / `-range`.** `{ query, sector, from, to, blockRange, count, blocks: [ ...records ] }`. `blocks` holds one record (the format above) per event of that sector, in chain order. Blocks that belong to other sectors are left out.

**3. `-alert 159`.** `{ alertBlock, sectorId, status, fromBlock, toBlock, count, blocks: [ ... ] }`. The list starts at the sector's last snapshot at or before the alert and ends at the first **normal** block (snapshot or reading) after the valve was reopened. So for the sequence snapshot 157, reading 158, alert 159, ..., valve reopened 169, reading 170 it returns 157 to 170, **without** the blocks that belong to other sectors in between. If the alert has not been resolved yet, the list runs up to the latest block of that sector and `status` is `active`. If the sector has no snapshot before the alert, the list starts at the sector's first block. Block 159 must contain an alert; otherwise the tool says so and suggests `-block 159`.

**5. `-alert 159 -time`.** The time between the alert block and the next valve reopening of the same sector, using the block timestamps:

```json
{
  "alertBlock": 159,
  "sectorId": "Sector_A",
  "reason": "ANOMALY_DETECTED",
  "alertedAt": "2026-11-27T13:43:00.000Z",
  "status": "resolved",
  "resolvedAt": "2026-11-27T13:44:20.000Z",
  "resolvedBy": { "reason": "SECTOR_RESET", "blockNumber": 169, "txHash": "0x..." },
  "timeToResolveSeconds": 80,
  "timeToResolve": "1m 20s"
}
```

A valve reopening is either the owner's `resetSector` (`SECTOR_RESET`) or a `DailyRollover` with `valveReopened = true` (`DAILY_ROLLOVER`, which only ever clears a quota closure). If nothing has reopened the valve yet, `status` is `active`, `resolvedAt` is `null` and `openFor` says how long it has been open (measured against this laptop's clock).

**6. `-type <type>`.** `{ type, sector, count, blockNumbers: [ ... ] }`, with `blocks` added by `-verbose`.

|Type|Matches|
|:--|:--|
|`alert`|any `SectorAlert` (leak or quota). `anomaly` is only `ANOMALY_DETECTED`, `quota` only `QUOTA_EXCEEDED`|
|`normal`|routine data: every `snapshot` plus every `reading`|
|`snapshot`|the 2-minute window average (`SnapshotRecorded`)|
|`reading`|a graph point sample (`ReadingRecorded`), or an `updateSectorState` that raised no alert (e.g. valve already closed / zero marker)|
|`rollover`|`DailyRollover`, with or without a valve reopening|
|`reset`|the owner's `SectorReset`|
|`reopen`|any valve reopening: a `reset`, or a `rollover` that reopened the valve|
|`admin`|sector, reporter, quota, threshold, day-offset, day-advance and ownership changes|

A block that holds events of several types shows up under each of them.

### Good to know

- **How it reads.** It loads every event of both contracts from block 0 (in windows of 2000 blocks, because Besu limits `eth_getLogs`). Events carry the sector, so most queries need no block scanning. The `reading` type has no event of its own, so `-type normal`, `-type reading`, `-block`, `-alert`, `-date` and `-range` also read the transactions of the blocks they cover. `-type normal` and `-type reading` scan the whole chain and get slower as it grows. `-date` and `-range` find their blocks by time first and scan only those.
- **Timing of `-time`.** The aggregator closes the valve first and writes to the chain afterwards, and block times have a 2-second period, so the real physical closure is slightly earlier than the alert block's time.
- **`severity`.** `ANOMALY_DETECTED` is `critical`, `QUOTA_EXCEEDED` is `warning`, everything else `info`. Change the `SEVERITY` table at the top of the script to match the dashboard.
- **Several alerts in one block** (two sectors): add `-sector` to `-alert`.
- **Errors you may see.** `Block N does not exist yet` (your node has not caught up), `Block N contains no alert` (use `-block N` to see what it holds), `Cannot read the date ...` (check the format and the quotes), `Missing ...besu.json` (same fix as the other read-only scripts).
- You can use it from code: `require("./scripts/admin/chain-query")` exports `createContext` and `run`.

---

## 5. Contract behaviour in short

**`WaterQuotaRegistry`**

- `updateSectorState(id, up, down, deltaQ, volume, quota)` keeps the **6-argument ABI** the aggregator uses, but the contract **ignores the passed `deltaQ` and `quota`**. It recomputes `deltaQ = max(up - down, 0)` and uses the owner's stored quota. `dailyVolumeUsed` is trusted from the reporter (a compromised reporter could under-report volume; limit the damage by removing it). Only a reporter bound to that sector can call it (`ReporterSectorMismatch` otherwise).
- If the valve is already closed it stores the numbers and stops: no re-alert, cause unchanged.
- `deltaQ > leakThreshold` closes with `ANOMALY_DETECTED` (cause 1). Otherwise `volume > quota` closes with `QUOTA_EXCEEDED` (cause 2). Both comparisons are strict, and leak wins over quota.
- A normal update **never reopens** a valve.
- The aggregator calls `updateSectorState` only when it reports a breach, so the registry's flow and volume fields hold the reading the breach was decided on, not a live value. The live picture is in the telemetry snapshots.
- `currentDay() = (block.timestamp + dayOffsetSeconds) / dayLengthSeconds + manualDayShift`. `dayLengthSeconds` is `immutable`, fixed at deploy (constructor argument, default 600). `dayOffsetSeconds` (owner, `setDayOffsetSeconds`) must stay below it. `advanceDay` (owner) adds one to `manualDayShift`.
- `addSector` creates a sector with the valve open and `quotaDay = currentDay()`.
- `rolloverQuotaDay` (sector reporter or owner, once per day index; reverts `RolloverNotDue` if the sector's stored day is already current): resets volume and reopens a **quota** closure; a **leak** closure stays closed. Emits `DailyRollover(id, dayIndex, valveReopened, ts)`.
- `resetSector` (owner): valve open, volume 0, cause cleared.
- `addReporter` binds one address to one existing sector (several addresses per sector are allowed; an address already bound reverts `AlreadyReporter`). `setLeakThreshold` and `setSectorQuota` must be greater than 0. `transferOwnership` hands over all admin rights, including the telemetry log's `setMinInterval`.
- `closeCause(id)`: `0` none, `1` leak, `2` quota.
- Events: `SectorAlert`, `SectorAdded`, `SectorReset`, `DailyRollover`, `QuotaChanged`, `LeakThresholdChanged`, `DayOffsetChanged`, `DayAdvanced`, `ReporterAdded`, `ReporterRemoved`, `OwnershipTransferred`.
- Custom errors: `NotOwner`, `ZeroAddress`, `ZeroSectorId`, `SectorAlreadyExists`, `SectorUnknown`, `QuotaMustBePositive`, `ThresholdMustBePositive`, `DayOffsetTooLarge`, `DayLengthMustBePositive`, `AlreadyReporter`, `NotAReporter`, `ReporterSectorMismatch`, `RolloverNotDue`.

**`WaterTelemetryLog`**

- Constructor `(registry, minIntervalSeconds)`. Reporters and the owner come from the registry, so a reporter key works for both contracts.
- `recordSnapshot(...)`: window average; TooSoon via `lastWriteAt`; emits `SnapshotRecorded`; updates `latestSnapshot`.
- `recordReading(..., sampleTs)`: point sample for graphs / alert-story end; no TooSoon; emits `ReadingRecorded`.
- Flow charts use `ReadingRecorded` (and breach details), not averages.
- `setMinInterval(v)`: registry owner only (`NotRegistryOwner`).

All flows and volumes are scaled **x100** (`500` = 5.00 L/min, `500000` = 5000 L).

## 5.1 Tests

`npx hardhat test` runs 32 cases on the in-process Hardhat network (no chain and no key needed).

- `test/registry.test.js` (26): ownership and owner-only functions, reporter binding (several per sector, wrong sector, removal), `deltaQ` recomputed and the passed `deltaQ` and quota ignored, leak and quota closures (a ΔQ equal to the threshold does not close, leak precedence, a single alert per closure, a later update keeps the original cause and never reopens), `resetSector`, rollover (same-day revert, quota closure reopens, leak closure stays), argument validation, ownership transfer, the day clock (`dayLengthSeconds`, zero day length rejected, `advanceDay`, `dayOffsetSeconds`), and a check that the bytecode contains no PUSH0.
- `test/telemetry.test.js` (6): recording an average snapshot, recording a point reading (no `TooSoon`, leaves `latestSnapshot` unchanged), `TooSoon` on snapshots, the 50000 cap for snapshot and reading, a reporter of another sector rejected, and `setMinInterval` owner-only.

If you change a contract, update the human-readable ABIs that copy its functions: `middleware/aggregator.js`, `middleware/owner-reset.js`, `middleware/diagnose-snapshot.js`, `scripts/admin/common.js`, the inline ABIs in `scripts/admin/read-history.js`, `chain-query.js`, `check-rollover.js` and `add-reporter.js`, and `frontend/apps/web/src/lib/abis.ts`. Then redeploy and refresh the addresses everywhere — including **`frontend/.env` `VITE_*_ADDRESS` on each laptop**, not only `middleware/.env`.

---

## 6. Offline note for building

`npx hardhat test` downloads the Solidity 0.8.24 compiler from `binaries.soliditylang.org` the first time. If a machine cannot reach it, Hardhat stops with `HH502`. Run the test on a machine that can, or allow that host once.

---

## 7. Verify on first live run

These cannot be proven without the real Besu chain. Re-check them after a chain rebuild or a redeploy.

1. **Zero-gas legacy transactions from unfunded wallets are accepted.** The first aggregator write from a fresh reporter wallet must be mined (`type: 0`, `gasPrice: 0`).
2. **Hardhat deploy over `gasPrice: 0`.** `deploy.js` must finish on Besu without "insufficient funds" or "gas price below minimum".
3. **Contract creation fits Besu's limits.** The contract is small; the genesis gas limit is huge, so this is expected to pass.
4. **Hardhat's automatic gas estimate works on Besu** (`eth_estimateGas` for a zero-gas-price call).
5. **`block.timestamp` runs close to wall-clock time.** QBFT with `emptyblockperiodseconds: 3600` can leave the latest block up to an hour old, but the next mined block gets a fresh timestamp. Confirm that `DailyRollover` and the `TooSoon` check (100 s minimum gap, against a 2-minute snapshot period) behave on the real chain.
6. **Custom errors decode** in the aggregator logs (`TooSoon`, `ReporterSectorMismatch`) through Besu's revert reasons. `check-rollover.js` and `middleware/diagnose-snapshot.js` can name the revert when the log does not.