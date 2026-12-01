/**
 * Redeploy only WaterTelemetryLog (keeps the existing registry / sectors / reporters).
 * Use after upgrading the telemetry ABI (averages + readings). Prints the new TELEMETRY_CONTRACT_ADDRESS.
 *
 * After this runs, on EVERY laptop update:
 *   - middleware/.env  TELEMETRY_CONTRACT_ADDRESS
 *   - frontend/.env    VITE_TELEMETRY_ADDRESS
 * then restart aggregators and the web dashboard (Vite reads env only at startup).
 * Skipping the frontend update leaves remotes at 0 L/min while local MQTT still looks fine.
 *
 *   npx hardhat run scripts/redeploy-telemetry.js --network besu
 */
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

const LEGACY = { type: 0, gasPrice: 0 };

async function main() {
  const { ethers } = hre;
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("OWNER_PRIVATE_KEY missing in hydro-contracts/.env");

  const depPath = path.join(__dirname, "..", "deployments", "besu.json");
  if (!fs.existsSync(depPath)) throw new Error(`Missing ${depPath}`);
  const deployment = JSON.parse(fs.readFileSync(depPath, "utf8"));
  if (!ethers.isAddress(deployment.registry)) throw new Error("deployments/besu.json has no registry address");

  const minInterval = BigInt(process.env.MIN_SNAPSHOT_INTERVAL_SECONDS || "100");
  const Log = await ethers.getContractFactory("WaterTelemetryLog");
  const telemetry = await Log.deploy(deployment.registry, minInterval, LEGACY);
  await telemetry.waitForDeployment();
  const telemetryAddress = await telemetry.getAddress();
  const blockNumber = await ethers.provider.getBlockNumber();

  deployment.telemetry = telemetryAddress;
  deployment.telemetryDeployer = deployer.address;
  deployment.telemetryBlockNumber = blockNumber;
  deployment.minSnapshotIntervalSeconds = minInterval.toString();
  fs.writeFileSync(depPath, JSON.stringify(deployment, null, 2));

  console.log(`WaterTelemetryLog ${telemetryAddress}`);
  console.log(`registry (unchanged) ${deployment.registry}`);
  console.log(`minIntervalSeconds ${minInterval}`);
  console.log(`Wrote ${depPath}`);
  console.log("");
  console.log("Update every laptop middleware/.env:");
  console.log(`TELEMETRY_CONTRACT_ADDRESS=${telemetryAddress}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
