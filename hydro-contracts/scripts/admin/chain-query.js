#!/usr/bin/env node
/**
 * HydroLedger chain query tool. Read only: needs no owner key, changes nothing on the chain.
 *
 * Put this file in hydro-contracts/scripts/admin/ (next to common.js) and run it from
 * hydro-contracts, exactly like read-history.js:
 *
 *   node scripts/admin/chain-query.js -block 270
 *   node scripts/admin/chain-query.js -date "27 Nov 2026" -sector A
 *   node scripts/admin/chain-query.js -alert 159
 *   node scripts/admin/chain-query.js -alert 159 -time
 *   node scripts/admin/chain-query.js -range "23 Nov 2026 22:16:52, 24 Nov 2026 20:41:31" -sector A
 *   node scripts/admin/chain-query.js -type alert            (optional: -sector B, -verbose)
 *
 * Output is JSON on stdout. Progress messages go to stderr, so you can pipe stdout to a file.
 * Uses RPC_URL from hydro-contracts/.env and deployments/besu.json, like the other admin scripts.
 *
 * Dates you type are read in THIS computer's time zone. Add -utc to read them as UTC, or write
 * an explicit zone ("2026-11-27T13:46:44Z"). Output times (detectedAt) are always UTC ISO.
 *
 * In PowerShell, always put dates in quotes: -range "23 Nov 2026 22:16:52, 24 Nov 2026 20:41:31"
 */
"use strict";

const { ethers } = require("ethers");
const { connect } = require("./common");

// ---------------------------------------------------------------------------
// Settings you may want to change
// ---------------------------------------------------------------------------
const SEVERITY = { ANOMALY_DETECTED: "critical", QUOTA_EXCEEDED: "warning" }; // anything else: "info"
const LOG_WINDOW = 2000; // blocks per eth_getLogs call (Besu limits the range)
const SCAN_BATCH = 25; // blocks fetched in parallel when scanning transactions

const REGISTRY_ABI = [
  "event SectorAlert(bytes32 indexed sectorId, string reason, uint256 timestamp)",
  "event SectorAdded(bytes32 indexed sectorId, uint256 quotaLimit)",
  "event SectorReset(bytes32 indexed sectorId, address indexed by, uint256 timestamp)",
  "event DailyRollover(bytes32 indexed sectorId, uint256 dayIndex, bool valveReopened, uint256 timestamp)",
  "event QuotaChanged(bytes32 indexed sectorId, uint256 oldQuota, uint256 newQuota, uint256 timestamp)",
  "event LeakThresholdChanged(uint256 oldValue, uint256 newValue)",
  "event DayOffsetChanged(uint256 oldValue, uint256 newValue)",
  "event DayAdvanced(uint256 newDayIndex, uint256 manualDayShift, address indexed by)",
  "event ReporterAdded(address indexed reporter, bytes32 indexed sectorId)",
  "event ReporterRemoved(address indexed reporter, bytes32 indexed sectorId)",
  "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
  "function updateSectorState(bytes32 sectorId, uint256 upstreamFlowRate, uint256 downstreamFlowRate, uint256 deltaQ, uint256 dailyVolumeUsed, uint256 dailyQuotaLimit)",
];
const TELEMETRY_ABI = [
  "event SnapshotRecorded(bytes32 indexed sectorId, uint256 upstreamFlowRate, uint256 downstreamFlowRate, uint256 deltaQ, uint256 dailyVolumeUsed, uint256 timestamp)",
  "event ReadingRecorded(bytes32 indexed sectorId, uint256 upstreamFlowRate, uint256 downstreamFlowRate, uint256 deltaQ, uint256 dailyVolumeUsed, uint256 timestamp)",
];

/**
 * Block types (a block can hold events of several kinds, so it can match several types).
 *   alert    a SectorAlert (leak or quota)         anomaly / quota: only that kind of alert
 *   snapshot 2-minute window average               reading: ReadingRecorded, or a no-alert updateSectorState
 *   normal   snapshot + reading (routine data)     rollover: a new quota day for a sector
 *   reset    owner reset (valve reopened)          reopen: any valve reopening (reset, or a rollover that reopened it)
 *   admin    sector/reporter/quota/threshold/day changes
 */
const TYPE_TESTS = {
  alert: (r) => r.kind === "alert",
  anomaly: (r) => r.kind === "alert" && r.reason === "ANOMALY_DETECTED",
  quota: (r) => r.kind === "alert" && r.reason === "QUOTA_EXCEEDED",
  normal: (r) => r.kind === "snapshot" || r.kind === "reading",
  snapshot: (r) => r.kind === "snapshot",
  reading: (r) => r.kind === "reading",
  rollover: (r) => r.kind === "rollover",
  reset: (r) => r.kind === "reset",
  reopen: (r) => r.reopens === true,
  admin: (r) => r.kind === "admin",
};
const TYPES_NEEDING_TX_SCAN = new Set(["normal", "reading"]); // also pick up no-alert updateSectorState txs (zero markers)

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const log = (...a) => console.error(...a);
const cmp = (a, b) => a.block - b.block || a.order - b.order;
const num = (v) => Number(v) / 100; // values are stored on-chain multiplied by 100
const snake = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
const unique = (arr) => [...new Set(arr)];

function sectorName(bytes32) {
  try {
    return ethers.decodeBytes32String(bytes32);
  } catch {
    return bytes32;
  }
}

/** "A", "a", "sector_a", "Sector A" -> "Sector_A" */
function normSector(s) {
  if (!s || s === true) return null;
  s = String(s).trim();
  if (/^[a-z]$/i.test(s)) return `Sector_${s.toUpperCase()}`;
  const m = /^sector[_\s-]?([a-z0-9]+)$/i.exec(s);
  if (m) return `Sector_${m[1].length === 1 ? m[1].toUpperCase() : m[1]}`;
  return s;
}

function fmtDuration(totalSeconds) {
  let s = Math.max(0, Math.round(totalSeconds));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (d || h) parts.push(`${h}h`);
  if (d || h || m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(" ");
}

/**
 * Parse what the user typed. No zone given -> this computer's time zone (or UTC with utc=true).
 * Note: new Date("2026-11-27") alone would be read as UTC by JavaScript, so ISO dates are
 * handled by hand to keep "local unless told otherwise" true everywhere.
 */
function parseWhen(text, utc) {
  const t = String(text).trim().replace(/^[("'\s]+|[)"'\s]+$/g, "");
  let d;
  if (/(Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.test(t)) {
    d = new Date(t);
  } else {
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
    if (iso) {
      const [y, mo, da, h, mi, s] = [iso[1], iso[2], iso[3], iso[4] || 0, iso[5] || 0, iso[6] || 0].map(Number);
      d = utc ? new Date(Date.UTC(y, mo - 1, da, h, mi, s)) : new Date(y, mo - 1, da, h, mi, s);
    } else {
      d = new Date(utc ? `${t} UTC` : t);
    }
  }
  if (Number.isNaN(d.getTime())) {
    throw new Error(`Cannot read the date "${text}". Try "23 Nov 2026 22:16:52" or "2026-11-23 22:16:52".`);
  }
  return d;
}

/** Start and end (ms) of the calendar day that contains the given date. */
function dayBounds(d, utc) {
  if (utc) {
    const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    return [start, start + 86400000 - 1];
  }
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); // handles 23/25-hour days
  return [start, next - 1];
}

/** -key value words... -flag  ->  { key: "value words", flag: true }. Values may contain spaces and commas. */
function parseArgs(argv) {
  const out = {};
  let key = null;
  const words = {};
  for (const tok of argv) {
    const eq = /^--?([A-Za-z][\w-]*)=(.*)$/.exec(tok);
    const flag = /^--?([A-Za-z][\w-]*)$/.exec(tok);
    if (eq) {
      key = null;
      out[eq[1].toLowerCase()] = eq[2];
    } else if (flag) {
      key = flag[1].toLowerCase();
      words[key] = [];
      out[key] = true;
    } else if (key) {
      words[key].push(tok);
      out[key] = words[key].join(" ");
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Reading the chain
// ---------------------------------------------------------------------------
async function createContext({ provider, deployment }) {
  const ctx = {
    provider,
    deployment,
    regIface: new ethers.Interface(REGISTRY_ABI),
    telIface: new ethers.Interface(TELEMETRY_ABI),
    regAddr: deployment.registry.toLowerCase(),
    latest: await provider.getBlockNumber(),
    times: new Map(), // block number -> unix seconds
    logRecords: [], // every event of both contracts, from the logs
    alertTxs: new Set(), // tx hashes that produced a SectorAlert
    reopens: new Map(), // sector -> its valve-reopening records, in order
  };
  await loadLogs(ctx);
  return ctx;
}

async function fetchLogs(provider, address, from, to) {
  const out = [];
  for (let s = from; s <= to; s += LOG_WINDOW) {
    out.push(...(await provider.getLogs({ address, fromBlock: s, toBlock: Math.min(s + LOG_WINDOW - 1, to) })));
  }
  return out;
}

function recordFromEvent(ev, l) {
  const hasSector = ev.fragment.inputs.some((i) => i.name === "sectorId");
  const a = ev.args;
  const rec = {
    block: l.blockNumber,
    order: l.index,
    logIndex: l.index,
    txHash: l.transactionHash,
    sectorId: hasSector ? sectorName(a.sectorId) : null,
    reopens: false,
  };
  switch (ev.name) {
    case "SectorAlert":
      return { ...rec, kind: "alert", reason: a.reason };
    case "SnapshotRecorded":
      return {
        ...rec,
        kind: "snapshot",
        reason: "SNAPSHOT_RECORDED",
        details: {
          upstreamLpm: num(a.upstreamFlowRate),
          downstreamLpm: num(a.downstreamFlowRate),
          deltaQLpm: num(a.deltaQ),
          dailyVolumeUsedL: num(a.dailyVolumeUsed),
          note: "window average (not plotted on flow charts)",
        },
      };
    case "ReadingRecorded":
      return {
        ...rec,
        kind: "reading",
        reason: "READING_REPORTED",
        sampleTs: Number(a.timestamp), // reporter sample time (graph x-axis)
        details: {
          upstreamLpm: num(a.upstreamFlowRate),
          downstreamLpm: num(a.downstreamFlowRate),
          deltaQLpm: num(a.deltaQ),
          dailyVolumeUsedL: num(a.dailyVolumeUsed),
        },
      };
    case "DailyRollover":
      return {
        ...rec,
        kind: "rollover",
        reason: "DAILY_ROLLOVER",
        reopens: Boolean(a.valveReopened),
        details: { dayIndex: Number(a.dayIndex), valveReopened: Boolean(a.valveReopened) },
      };
    case "SectorReset":
      // resetSector is owner-only; chain stores only the wallet, so label the role here
      return {
        ...rec,
        kind: "reset",
        reason: "SECTOR_RESET",
        reopens: true,
        details: {
          sector: sectorName(a.sectorId),
          by: "Owner",
          wallet: String(a.by),
          valveReopened: true,
        },
      };
    default: {
      const details = {};
      if (hasSector) details.sector = sectorName(a.sectorId);
      for (const input of ev.fragment.inputs) {
        if (input.name === "sectorId") continue;
        // Owner-only admin txs only store the wallet on-chain — label the role for display
        if (input.name === "by") {
          details.by = "Owner";
          details.wallet = String(a.by);
          continue;
        }
        details[input.name] = String(a[input.name]);
      }
      return { ...rec, kind: "admin", reason: snake(ev.name), details };
    }
  }
}

async function loadLogs(ctx) {
  const sources = [
    [ctx.deployment.registry, ctx.regIface],
    [ctx.deployment.telemetry, ctx.telIface],
  ];
  for (const [address, iface] of sources) {
    for (const l of await fetchLogs(ctx.provider, address, 0, ctx.latest)) {
      let ev;
      try {
        ev = iface.parseLog({ topics: l.topics, data: l.data });
      } catch {
        continue;
      }
      if (!ev) continue;
      const rec = recordFromEvent(ev, l);
      if (rec.kind === "alert") ctx.alertTxs.add(String(l.transactionHash).toLowerCase());
      ctx.logRecords.push(rec);
    }
  }
  ctx.logRecords.sort(cmp);
  await enrichAlertDetails(ctx);
  for (const r of ctx.logRecords) {
    if (!r.reopens || !r.sectorId) continue;
    if (!ctx.reopens.has(r.sectorId)) ctx.reopens.set(r.sectorId, []);
    ctx.reopens.get(r.sectorId).push(r);
  }
}

/**
 * SectorAlert has no flow fields. The same transaction called updateSectorState with the
 * measured rates — attach those so date/alert graphs can plot the leak (ΔQ), not only snapshots.
 */
async function enrichAlertDetails(ctx) {
  const alerts = ctx.logRecords.filter((r) => r.kind === "alert" && r.txHash);
  for (let i = 0; i < alerts.length; i += SCAN_BATCH) {
    const chunk = alerts.slice(i, i + SCAN_BATCH);
    const txs = await Promise.all(chunk.map((r) => ctx.provider.getTransaction(r.txHash)));
    for (let k = 0; k < chunk.length; k++) {
      const tx = txs[k];
      if (!tx || !tx.data) continue;
      let parsed;
      try {
        parsed = ctx.regIface.parseTransaction({ data: tx.data });
      } catch {
        continue;
      }
      if (!parsed || parsed.name !== "updateSectorState") continue;
      const up = parsed.args[1];
      const down = parsed.args[2];
      chunk[k].details = {
        upstreamLpm: num(up),
        downstreamLpm: num(down),
        // Match the contract: store recomputed ΔQ, not the ignored calldata field.
        deltaQLpm: num(up > down ? up - down : 0n),
        dailyVolumeUsedL: num(parsed.args[4]),
      };
    }
  }
}

/**
 * Walk blocks from..to, remember their times, and return the "reading" records: successful
 * updateSectorState calls that raised no alert (the valve was already closed on-chain).
 * These have no event, so the transactions themselves have to be read.
 */
async function scanBlocks(ctx, from, to) {
  const readings = [];
  const total = to - from + 1;
  for (let s = from; s <= to; s += SCAN_BATCH) {
    const nums = [];
    for (let n = s; n <= Math.min(s + SCAN_BATCH - 1, to); n++) nums.push(n);
    const blocks = await Promise.all(nums.map((n) => ctx.provider.getBlock(n, true)));
    for (const b of blocks) {
      if (!b) continue;
      ctx.times.set(b.number, b.timestamp);
      for (const tx of b.prefetchedTransactions || []) {
        if (!tx.to || tx.to.toLowerCase() !== ctx.regAddr) continue;
        if (ctx.alertTxs.has(String(tx.hash).toLowerCase())) continue; // already an alert record
        let parsed;
        try {
          parsed = ctx.regIface.parseTransaction({ data: tx.data });
        } catch {
          continue;
        }
        if (!parsed || parsed.name !== "updateSectorState") continue;
        const receipt = await ctx.provider.getTransactionReceipt(tx.hash);
        if (!receipt || receipt.status !== 1) continue; // a failed transaction changed nothing
        const up = parsed.args[1];
        const down = parsed.args[2];
        readings.push({
          block: b.number,
          order: tx.index,
          logIndex: 0,
          txHash: tx.hash,
          sectorId: sectorName(parsed.args[0]),
          kind: "reading",
          reason: "READING_REPORTED",
          reopens: false,
          details: {
            upstreamLpm: num(up),
            downstreamLpm: num(down),
            deltaQLpm: num(up > down ? up - down : 0n),
            dailyVolumeUsedL: num(parsed.args[4]),
            note: "report accepted, no alert raised (valve already closed on-chain)",
          },
        });
      }
    }
    if (total > 200) log(`  scanned up to block ${Math.min(s + SCAN_BATCH - 1, to)} of ${to}`);
  }
  return readings;
}

/** Make sure every block used by these records has a known timestamp. */
async function fillTimes(ctx, records) {
  const missing = unique(records.map((r) => r.block)).filter((n) => !ctx.times.has(n));
  for (let i = 0; i < missing.length; i += SCAN_BATCH) {
    const chunk = missing.slice(i, i + SCAN_BATCH);
    const blocks = await Promise.all(chunk.map((n) => ctx.provider.getBlock(n, false)));
    blocks.forEach((b, k) => {
      if (b) ctx.times.set(chunk[k], b.timestamp);
    });
  }
}

/** First block whose timestamp is >= ts (unix seconds). Block times only ever grow, so bisect. */
async function firstBlockAtOrAfter(ctx, ts) {
  let lo = 0;
  let hi = ctx.latest + 1; // ctx.latest + 1 means "none"
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const b = await ctx.provider.getBlock(mid, false);
    if (b.timestamp >= ts) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

// ---------------------------------------------------------------------------
// Turning records into the output format
// ---------------------------------------------------------------------------
function findResolver(ctx, alert) {
  return (ctx.reopens.get(alert.sectorId) || []).find((r) => cmp(r, alert) > 0) || null;
}

function toPublic(ctx, r) {
  const ts = r.sampleTs != null ? r.sampleTs : ctx.times.get(r.block);
  const out = {
    id: `${r.txHash}-${r.logIndex}`,
    reason: r.reason,
    severity: r.kind === "alert" ? SEVERITY[r.reason] || "info" : "info",
    title: `${r.reason} · ${r.sectorId || "All sectors"}`,
    sectorId: r.sectorId,
    detectedAt: ts === undefined || ts === null ? null : new Date(Number(ts) * 1000).toISOString(),
    status: r.kind === "alert" ? (findResolver(ctx, r) ? "resolved" : "active") : "recorded",
    txHash: r.txHash,
    blockNumber: r.block,
  };
  if (r.details) out.details = r.details;
  return out;
}

async function publish(ctx, records) {
  const sorted = [...records].sort(cmp);
  await fillTimes(ctx, sorted);
  return sorted.map((r) => toPublic(ctx, r));
}

function pickAlert(ctx, block, sector) {
  const found = ctx.logRecords.filter((r) => r.kind === "alert" && r.block === block && (!sector || r.sectorId === sector));
  if (found.length === 0) {
    throw new Error(`Block ${block} contains no alert${sector ? ` for ${sector}` : ""}. Use -block ${block} to see what it holds.`);
  }
  if (found.length > 1) {
    throw new Error(`Block ${block} holds alerts for several sectors (${found.map((a) => a.sectorId).join(", ")}). Add -sector.`);
  }
  return found[0];
}

// ---------------------------------------------------------------------------
// The six functions
// ---------------------------------------------------------------------------

/** 1) Everything that happened in one block. One event -> an object; several -> an array. */
async function blockData(ctx, n) {
  if (!Number.isInteger(n) || n < 0) throw new Error("-block needs a block number, for example -block 270.");
  if (n > ctx.latest) throw new Error(`Block ${n} does not exist yet. The latest block is ${ctx.latest}.`);
  const readings = await scanBlocks(ctx, n, n);
  const records = [...ctx.logRecords.filter((r) => r.block === n), ...readings];
  if (records.length === 0) {
    const b = ctx.times.get(n);
    return { blockNumber: n, detectedAt: b ? new Date(b * 1000).toISOString() : null, events: [], note: "No HydroLedger events in this block." };
  }
  const out = await publish(ctx, records);
  return out.length === 1 ? out[0] : out;
}

/** Resolve [fromMs, toMs] to the blocks inside it and return the records of those blocks. */
async function recordsBetween(ctx, fromMs, toMs, sector) {
  const fromTs = Math.ceil(fromMs / 1000);
  const toTs = Math.floor(toMs / 1000);
  const lo = await firstBlockAtOrAfter(ctx, fromTs);
  const hi = (await firstBlockAtOrAfter(ctx, toTs + 1)) - 1;
  if (lo > hi) return { lo, hi, records: [] };
  const readings = await scanBlocks(ctx, lo, hi);
  const inScope = (r) => r.block >= lo && r.block <= hi && (!sector || r.sectorId === sector);
  return { lo, hi, records: [...ctx.logRecords, ...readings].filter(inScope) };
}

/** 2) and 4) All blocks of a sector inside a time window (a whole day is just a window). */
async function blocksInWindow(ctx, fromMs, toMs, sector, label) {
  const { lo, hi, records } = await recordsBetween(ctx, fromMs, toMs, sector);
  const blocks = await publish(ctx, records);
  return {
    ...label,
    sector: sector || "all",
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
    blockRange: lo > hi ? null : [lo, hi],
    count: blocks.length,
    blocks,
  };
}

/** True when a normal reading/snapshot is a valve-closed zero marker (not recovered flow). */
function isZeroFlow(r) {
  const d = r && r.details;
  if (!d) return false;
  return Number(d.upstreamLpm) === 0 && Number(d.downstreamLpm) === 0;
}

/** 3) Alert story: from the last reading/snapshot before the alert, to the next non-zero reading after reopen. */
async function alertStory(ctx, block, sector) {
  const alert = pickAlert(ctx, block, sector);
  const mine = ctx.logRecords.filter((r) => r.sectorId === alert.sectorId);
  const start =
    mine.filter((r) => r.kind === "reading" && cmp(r, alert) <= 0).pop() ||
    mine.filter((r) => r.kind === "snapshot" && cmp(r, alert) <= 0).pop() ||
    mine[0];
  const resolver = findResolver(ctx, alert);

  // Include through the next post-reset window reading (and any updateSectorState zeros).
  let scanTo = ctx.latest;
  if (resolver) {
    const nextReading = mine.find((r) => r.kind === "reading" && cmp(r, resolver) > 0 && !isZeroFlow(r));
    const nextSnap = mine.find((r) => r.kind === "snapshot" && cmp(r, resolver) > 0);
    if (nextReading) scanTo = nextReading.block;
    else if (nextSnap) scanTo = nextSnap.block;
  }
  const readings = (await scanBlocks(ctx, start.block, scanTo)).filter((r) => r.sectorId === alert.sectorId);
  const timeline = [...mine, ...readings].sort(cmp);

  let end;
  if (resolver) {
    // Story ends on the next graph reading after reopen (window-last / live), not the average snapshot.
    end =
      timeline.find((r) => cmp(r, resolver) > 0 && r.kind === "reading" && !isZeroFlow(r)) ||
      timeline.find((r) => cmp(r, resolver) > 0 && r.kind === "reading") ||
      resolver;
  } else {
    end = timeline[timeline.length - 1]; // still open: everything up to now
  }
  const slice = timeline.filter((r) => cmp(r, start) >= 0 && cmp(r, end) <= 0);
  const blocks = await publish(ctx, slice);
  return {
    alertBlock: block,
    sectorId: alert.sectorId,
    status: resolver ? "resolved" : "active",
    fromBlock: start.block,
    toBlock: end.block,
    count: blocks.length,
    blocks,
  };
}

/** 5) How long an alert stayed open: time to the next valve reopening of the same sector. */
async function alertResolutionTime(ctx, block, sector) {
  const alert = pickAlert(ctx, block, sector);
  const resolver = findResolver(ctx, alert);
  await fillTimes(ctx, [alert, resolver].filter(Boolean));
  const alertedAt = ctx.times.get(alert.block);
  const base = {
    alertBlock: block,
    sectorId: alert.sectorId,
    reason: alert.reason,
    alertedAt: new Date(alertedAt * 1000).toISOString(),
  };
  if (!resolver) {
    const open = Math.round(Date.now() / 1000 - alertedAt);
    return { ...base, status: "active", resolvedAt: null, note: "No valve reopening has been recorded yet.", openForSeconds: open, openFor: fmtDuration(open) };
  }
  const resolvedAt = ctx.times.get(resolver.block);
  const secs = resolvedAt - alertedAt;
  return {
    ...base,
    status: "resolved",
    resolvedAt: new Date(resolvedAt * 1000).toISOString(),
    resolvedBy: { reason: resolver.reason, blockNumber: resolver.block, txHash: resolver.txHash },
    timeToResolveSeconds: secs,
    timeToResolve: fmtDuration(secs),
  };
}

/** 6) Block numbers of one type, optionally for one sector. */
async function blocksOfType(ctx, type, sector, verbose) {
  const test = TYPE_TESTS[type];
  if (!test) throw new Error(`Unknown type "${type}". Types: ${Object.keys(TYPE_TESTS).join(", ")}.`);
  let pool = ctx.logRecords;
  if (TYPES_NEEDING_TX_SCAN.has(type)) {
    log(`Type "${type}" has no event of its own, so every block is scanned (this can take a while)...`);
    pool = [...pool, ...(await scanBlocks(ctx, 0, ctx.latest))];
  }
  const matches = pool.filter((r) => test(r) && (!sector || r.sectorId === sector)).sort(cmp);
  const out = { type, sector: sector || "all", count: unique(matches.map((r) => r.block)).length, blockNumbers: unique(matches.map((r) => r.block)) };
  if (verbose) out.blocks = await publish(ctx, matches);
  return out;
}

// ---------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------
const USAGE = `HydroLedger chain query (read only)

  -block <n>                               what happened in block n
  -date <day> [-sector A]                  all blocks of that day (that sector)
  -alert <n>                               the alert in block n, from its snapshot to the first normal block after the valve reopened
  -alert <n> -time                         how long that alert took to be resolved
  -range "<from>, <to>" [-sector A]        all blocks in a time window (or: -from <time> -to <time>)
  -type <type> [-sector A] [-verbose]      block numbers of one type
        types: ${Object.keys(TYPE_TESTS).join(", ")}

  -sector accepts A, Sector_A, sector a.   -utc reads the dates you type as UTC (default: this computer's time zone).
  Put dates in quotes, for example "23 Nov 2026 22:16:52" or "2026-11-23 22:16:52".`;

function splitRange(text) {
  const t = String(text).trim().replace(/^[("'\s]+|[)"'\s]+$/g, "");
  const parts = t.split(/\s*,\s*|\s+to\s+/i).filter(Boolean);
  if (parts.length !== 2) throw new Error(`-range needs two dates separated by a comma, for example -range "23 Nov 2026 22:16:52, 24 Nov 2026 20:41:31".`);
  return parts;
}

async function run(ctx, args) {
  const sector = normSector(args.sector || args.s);
  const utc = Boolean(args.utc);
  const need = (k) => {
    if (args[k] === true || args[k] === undefined) throw new Error(`-${k} needs a value.`);
    return args[k];
  };

  if (args.block !== undefined) return blockData(ctx, Number(need("block")));

  if (args.type !== undefined) return blocksOfType(ctx, String(need("type")).toLowerCase(), sector, Boolean(args.verbose));

  if (args.alert !== undefined) {
    const n = Number(need("alert"));
    if (!Number.isInteger(n)) throw new Error("-alert needs a block number, for example -alert 159.");
    return args.time || args.resolve ? alertResolutionTime(ctx, n, sector) : alertStory(ctx, n, sector);
  }

  if (args.range !== undefined || (args.from !== undefined && args.to !== undefined)) {
    const [a, b] = args.range !== undefined ? splitRange(need("range")) : [need("from"), need("to")];
    const from = parseWhen(a, utc).getTime();
    const to = parseWhen(b, utc).getTime();
    if (from > to) throw new Error("The range starts after it ends.");
    return blocksInWindow(ctx, from, to, sector, { query: "range" });
  }

  if (args.date !== undefined) {
    const [start, end] = dayBounds(parseWhen(need("date"), utc), utc);
    return blocksInWindow(ctx, start, end, sector, { query: "date", date: String(args.date) });
  }

  console.log(USAGE);
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h || process.argv.length <= 2) {
    console.log(USAGE);
    return;
  }
  const conn = connect({ readOnly: true });
  log(`Node ${conn.url}`);
  const ctx = await createContext(conn);
  log(`Chain is at block ${ctx.latest}.`);
  const result = await run(ctx, args);
  if (result !== null) console.log(JSON.stringify(result, null, 2));
}

module.exports = { createContext, run, parseArgs, parseWhen, dayBounds, normSector, fmtDuration };

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err.shortMessage || err.message || err);
      process.exit(1);
    });
}
