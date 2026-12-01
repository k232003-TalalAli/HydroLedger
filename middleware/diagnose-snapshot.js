/**
 * Explains why recordSnapshot / recordReading fail for THIS laptop's aggregator.
 * Read only: sends no transaction, and never prints the private key.
 *
 * Usage (from middleware):
 *   node diagnose-snapshot.js
 */
const dotenv = require("dotenv");
const { ethers } = require("ethers");

dotenv.config({ quiet: true });

const rpc = process.env.RPC_URL;
const key = (process.env.PRIVATE_KEY || "").trim();
const registryAddr = process.env.CONTRACT_ADDRESS;
const telemetryAddr = process.env.TELEMETRY_CONTRACT_ADDRESS;
const sector = process.env.SECTOR_ID;

for (const [name, v] of Object.entries({
  RPC_URL: rpc,
  PRIVATE_KEY: key,
  CONTRACT_ADDRESS: registryAddr,
  TELEMETRY_CONTRACT_ADDRESS: telemetryAddr,
  SECTOR_ID: sector,
})) {
  if (!v) {
    console.error(`${name} is missing from middleware/.env`);
    process.exit(1);
  }
}

const provider = new ethers.JsonRpcProvider(rpc, 1338, { staticNetwork: true });
const reporter = new ethers.Wallet(key).address;
const sectorId = ethers.encodeBytes32String(sector);
const nowTs = Math.floor(Date.now() / 1000);

const telemetry = new ethers.Contract(
  telemetryAddr,
  [
    "function registry() view returns (address)",
    "function minIntervalSeconds() view returns (uint256)",
    "function latestSnapshot(bytes32) view returns (uint256 up, uint256 down, uint256 dq, uint256 volume, uint256 timestamp)",
    "function lastWriteAt(bytes32) view returns (uint256)",
    "function snapshotCount(bytes32) view returns (uint256)",
    "function readingCount(bytes32) view returns (uint256)",
    "function recordSnapshot(bytes32 sectorId, uint256 up, uint256 down, uint256 dq, uint256 volume)",
    "function recordReading(bytes32 sectorId, uint256 up, uint256 down, uint256 dq, uint256 volume, uint256 sampleTs)",
    "error NotSectorReporter()",
    "error TooSoon()",
    "error FlowOutOfRange()",
  ],
  provider
);

const ok = (m) => console.log(`  OK    ${m}`);
const bad = (m) => console.log(`  FAIL  ${m}`);
const fmt = (ts) => new Date(Number(ts) * 1000).toLocaleString("en-GB", { hour12: false });

async function main() {
  console.log(`Node:      ${rpc}`);
  console.log(`Sector:    ${sector}`);
  console.log(`Reporter:  ${reporter}`);
  console.log(`Telemetry: ${telemetryAddr}\n`);

  const code = await provider.getCode(telemetryAddr);
  if (code === "0x") {
    bad("No contract at TELEMETRY_CONTRACT_ADDRESS.");
    return;
  }

  const usedRegistry = await telemetry.registry();
  if (usedRegistry.toLowerCase() === registryAddr.toLowerCase()) ok("Telemetry tied to CONTRACT_ADDRESS.");
  else bad(`Telemetry registry ${usedRegistry} != ${registryAddr}`);

  const registry = new ethers.Contract(
    usedRegistry,
    ["function reporterSector(address) view returns (bytes32)"],
    provider
  );
  const bound = await registry.reporterSector(reporter);
  if (bound === ethers.ZeroHash) bad("Reporter not bound.");
  else ok(`Bound to ${ethers.decodeBytes32String(bound)}.`);

  const [count, readings, minInterval, lastWrite] = await Promise.all([
    telemetry.snapshotCount(sectorId),
    telemetry.readingCount(sectorId),
    telemetry.minIntervalSeconds(),
    telemetry.lastWriteAt(sectorId),
  ]);
  console.log(`\n  Snapshots (averages): ${count}`);
  console.log(`  Readings (graph points): ${readings}`);
  console.log(`  minIntervalSeconds: ${minInterval}`);
  console.log(`  lastWriteAt: ${Number(lastWrite) ? fmt(lastWrite) : "never"}`);

  console.log("\nDry run recordSnapshot:");
  try {
    await provider.call({
      from: reporter,
      to: telemetryAddr,
      data: telemetry.interface.encodeFunctionData("recordSnapshot", [sectorId, 2000, 2000, 0, 0]),
    });
    ok("recordSnapshot would succeed.");
  } catch (err) {
    let reason = err.shortMessage || err.message;
    try {
      reason = telemetry.interface.parseError(err.data).name;
    } catch {
      /* keep */
    }
    bad(`recordSnapshot → ${reason}`);
  }

  console.log("\nDry run recordReading:");
  try {
    await provider.call({
      from: reporter,
      to: telemetryAddr,
      data: telemetry.interface.encodeFunctionData("recordReading", [sectorId, 2000, 2000, 0, 0, nowTs]),
    });
    ok("recordReading would succeed.");
  } catch (err) {
    let reason = err.shortMessage || err.message;
    try {
      reason = telemetry.interface.parseError(err.data).name;
    } catch {
      /* keep */
    }
    bad(`recordReading → ${reason}`);
    if (/recordReading|invalid|no matching/i.test(String(reason))) {
      console.log("        -> Redeploy telemetry: npx hardhat run scripts/redeploy-telemetry.js --network besu");
    }
  }
}

main().catch((err) => {
  console.error(err.shortMessage || err.message || err);
  process.exit(1);
});
