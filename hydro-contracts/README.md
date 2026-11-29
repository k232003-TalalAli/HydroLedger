# HydroLedger Contracts (`hydro-contracts/`)

Hardhat project for the two smart contracts that give the water network a tamper-proof audit trail on our private Besu chain (QBFT, chain ID 1338). It also holds the deploy script, the wallet generator and the owner/read-only admin scripts.

|Contract|Purpose|
|:--|:--|
|`WaterQuotaRegistry`|Per-sector state, alerts (`SectorAlert`), quotas, leak threshold, the quota-day clock, roles (one owner, reporter wallets bound to one sector each).|
|`WaterTelemetryLog`|The latest snapshot per sector (the aggregator sends a 4-minute average) plus a counter. History lives in events. It reads reporters and the owner from the registry. Not connected to valve logic.|

A smart contract cannot talk to MQTT or to a valve. The **aggregator closes the valve physically**; the contract re-checks the thresholds on-chain, sets `isValveClosed` and emits `SectorAlert`, which is the audit record. **Closing a valve never waits for the chain. Reopening does.**

You use Hardhat only on **laptop A** (compile, test, deploy, owner admin). The aggregators never use Hardhat; they only need the deployed addresses. Laptops B and C can run the read-only scripts (section 4).

---

## 1. Layout

```text
hydro-contracts/
  contracts/WaterQuotaRegistry.sol    contracts/WaterTelemetryLog.sol
  test/registry.test.js (26 tests)    test/telemetry.test.js (5 tests)
  scripts/make-wallets.js             scripts/deploy.js
  scripts/admin/common.js             shared loader and ABIs for the admin scripts
  scripts/admin/read-sector.js        scripts/admin/read-history.js      scripts/admin/check-rollover.js   (read only)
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
|`MIN_SNAPSHOT_INTERVAL_SECONDS`|`210`|Minimum gap between two snapshots of one sector. Stays just under the aggregator's 4-minute period|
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

Copy the address lines into each laptop's `middleware/.env` (the remaining aggregator settings are in `../middleware/README.md`). Hand each reporter private key to its laptop by a private channel and delete the copies.

> Do **not** run the deploy twice. A second run creates a second, empty set of contracts that nobody uses, and overwrites `deployments/besu.json` with their addresses. `deploy.js` also hard-codes the three sectors; a fourth sector needs `addSector` and `addReporter` from a Hardhat console (section 4).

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
```

- `advance-day.js` calls `advanceDay()` (owner only, adds one day to `currentDay()` through `manualDayShift`) and then `rolloverQuotaDay` for each sector (all sectors in `deployments/besu.json` unless you name some): volume resets and a **quota** closure reopens at once; a **leak** closure stays closed. The aggregators see the new day on their next poll, find the sector's stored day already current, and send nothing. If a rollover fails, the script keeps going and exits with an error at the end.
- `reset-sector.js` **does not touch MQTT**. The sector's aggregator notices the on-chain reopen on its next poll (up to `CHAIN_POLL_SEC`, default 30 s) and opens its own valve. For automatic resets from the Node-RED or dashboard button, run `middleware/owner-reset.js` on laptop A (see `../middleware/README.md`).
- `set-quota.js` takes litres (any positive number) and stores them x100.
- `add-reporter.js` binds the address to the sector. If the address is already bound to a sector it is removed from that sector first, so the script can also move a wallet. It does **not** remove other wallets already bound to the sector. To retire a leaked key, bind the new wallet with this script, then call `removeReporter(oldAddress)` from a Hardhat console.
- `set-min-interval.js` changes `WaterTelemetryLog.minIntervalSeconds` (a whole number of seconds, 0 or more). The aggregator's `SNAPSHOT_INTERVAL_MIN` (minutes) must stay at least as long, or snapshots are rejected with `TooSoon`.
- `read-sector.js` prints the valve state and close cause, the quota, the sector's stored quota day against the chain day (with the day length and manual shift), the last report stored in the registry (written only when a breach is reported, so it is not a live reading), the latest telemetry snapshot with the total count, and every `SectorAlert`, `SectorReset`, `DailyRollover` and `SnapshotRecorded` event of that sector from block 0.
- `read-history.js` walks every block from 0 and prints a plain-English history: a "Right now" header, then one group per telemetry snapshot with the blocks written after it (sector creation, alerts, resets, rollovers, quota changes, reporter changes, and the reporter's readings). Runs of reports sent while the valve was already closed are folded into one line. It scans the whole chain, so it takes longer as the chain grows. Times are shown in the local time zone.
- `check-rollover.js` takes the sector and a reporter address (the aggregator logs it as `[CHAIN] Reporter 0x...`). It prints whether the sector exists, which sector that reporter is bound to, the owner, the stored quota day against the chain day, the latest block time against the laptop clock, and the result of simulating `rolloverQuotaDay` as that reporter, including the revert name (`RolloverNotDue`, `ReporterSectorMismatch`, ...).

**Reading from laptop B or C.** The read-only scripts need only `ethers` and `dotenv`. Copy `hydro-contracts` there, run `npm install --omit=dev` (this keeps Hardhat out), and create a `.env` that contains just `RPC_URL=http://127.0.0.1:8545` (no keys; with no owner key, `owner-reset.js` cannot start on that laptop either). Then either copy `deployments/besu.json` from laptop A or put `CONTRACT_ADDRESS` and `TELEMETRY_CONTRACT_ADDRESS` in `.env`. On laptop A use `8545` (node1) or `8546` (node2).

**No script by design:** `addSector`, `setLeakThreshold`, `setDayOffsetSeconds`, `removeReporter`, `transferOwnership`. Call them from a short Hardhat console session on laptop A, for example:

```powershell
npx hardhat console --network besu
> const reg = await ethers.getContractAt("WaterQuotaRegistry", "<registry address from deployments/besu.json>")
> await (await reg.setLeakThreshold(700)).wait()      // 7.00 L/min, scaled x100
```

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
- `recordSnapshot(sectorId, up, down, deltaQ, volume)`: the caller must be bound to `sectorId` in the registry (`NotSectorReporter`), at least `minIntervalSeconds` must have passed since that sector's previous snapshot (`TooSoon`), and `up`, `down` and `deltaQ` must each be `<= 50000` (500 L/min, `FlowOutOfRange`). The volume has no cap.
- It stores only `latestSnapshot[sectorId]` and increments `snapshotCount[sectorId]`; every snapshot is emitted as `SnapshotRecorded`, and that event stream is the history.
- `setMinInterval(v)`: registry owner only (`NotRegistryOwner`).

All flows and volumes are scaled **x100** (`500` = 5.00 L/min, `500000` = 5000 L).

## 5.1 Tests

`npx hardhat test` runs 31 cases on the in-process Hardhat network (no chain and no key needed).

- `test/registry.test.js` (26): ownership and owner-only functions, reporter binding (several per sector, wrong sector, removal), `deltaQ` recomputed and the passed `deltaQ` and quota ignored, leak and quota closures (a ΔQ equal to the threshold does not close, leak precedence, a single alert per closure, a later update keeps the original cause and never reopens), `resetSector`, rollover (same-day revert, quota closure reopens, leak closure stays), argument validation, ownership transfer, the day clock (`dayLengthSeconds`, zero day length rejected, `advanceDay`, `dayOffsetSeconds`), and a check that the bytecode contains no PUSH0.
- `test/telemetry.test.js` (5): recording a snapshot, `TooSoon`, the 50000 cap with a large volume accepted, a reporter of another sector rejected, and `setMinInterval` owner-only.

If you change a contract, update the human-readable ABIs that copy its functions: `middleware/aggregator.js`, `middleware/owner-reset.js`, `middleware/diagnose-snapshot.js`, `scripts/admin/common.js`, the inline ABIs in `scripts/admin/read-history.js`, `check-rollover.js` and `add-reporter.js`, and `frontend/apps/web/src/lib/abis.ts`. Then redeploy and refresh the addresses everywhere.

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
5. **`block.timestamp` runs close to wall-clock time.** QBFT with `emptyblockperiodseconds: 3600` can leave the latest block up to an hour old, but the next mined block gets a fresh timestamp. Confirm that `DailyRollover` and the `TooSoon` check (210 s minimum gap, against a 4-minute snapshot period) behave on the real chain.
6. **Custom errors decode** in the aggregator logs (`TooSoon`, `ReporterSectorMismatch`) through Besu's revert reasons. `check-rollover.js` and `middleware/diagnose-snapshot.js` can name the revert when the log does not.