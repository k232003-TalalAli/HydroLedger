const crypto = require("node:crypto");
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const jwt = require("jsonwebtoken");
const mqtt = require("mqtt");
const { ethers } = require("ethers");
const { SiweMessage } = require("siwe");
const { resolveLocalSecret } = require("../../scripts/localSecrets");
require("dotenv").config();

const REGISTRY_ABI = [
  "function reporterSector(address) view returns (bytes32)",
];

const app = express();
app.use(express.json({ limit: "50kb" }));
const allowedOrigins = String(process.env.ALLOWED_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
const allowedDomains = String(process.env.SIWE_DOMAIN || "localhost:5173")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error("Origin not allowed"));
    },
    credentials: false,
  }),
);

const chainId = Number(process.env.CHAIN_ID || 1338);
const rpcUrl = process.env.RPC_URL || "http://127.0.0.1:8545";
const registryAddress = process.env.REGISTRY_ADDRESS;
const ownerAddress = (process.env.OWNER_ADDRESS || "").toLowerCase();
const siweDomain = allowedDomains[0] || "localhost:5173";
const jwtSecret = resolveLocalSecret(process.env.JWT_SECRET, "JWT_SECRET");
const jwtTtlSec = Number(process.env.JWT_TTL_SECONDS || 900);
const hmacSecret = resolveLocalSecret(process.env.COMMAND_HMAC_SECRET, "COMMAND_HMAC_SECRET");
const port = Number(process.env.PORT || 4000);
const mqttUser = process.env.COMMAND_BROKER_USER || undefined;
const mqttPass = process.env.COMMAND_BROKER_PASSWORD || undefined;

if (!registryAddress) {
  throw new Error("REGISTRY_ADDRESS is required");
}

const provider = new ethers.JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });
const registry = new ethers.Contract(registryAddress, REGISTRY_ABI, provider);

const brokers = {
  Sector_A: process.env.COMMAND_BROKER_SECTOR_A || "mqtt://127.0.0.1:1883",
  Sector_B: process.env.COMMAND_BROKER_SECTOR_B || "mqtt://127.0.0.1:1883",
  Sector_C: process.env.COMMAND_BROKER_SECTOR_C || "mqtt://127.0.0.1:1883",
};

const mqttClients = new Map();
function getMqttClient(sector) {
  if (mqttClients.has(sector)) return mqttClients.get(sector);
  const client = mqtt.connect(brokers[sector], {
    username: mqttUser,
    password: mqttPass,
  });
  client.on("error", (err) => {
    console.error(`[relay] mqtt ${sector} error:`, err.message);
  });
  mqttClients.set(sector, client);
  return client;
}

const nonces = new Map(); // nonce -> { address, expiresAt }
const usedNonce = new Set();

function randomNonce() {
  return crypto.randomBytes(16).toString("hex");
}

function makeNonce(address) {
  const nonce = randomNonce();
  nonces.set(nonce, {
    address: String(address || "").toLowerCase(),
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  return nonce;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of nonces.entries()) {
    if (v.expiresAt <= now) nonces.delete(k);
  }
}, 60000).unref();

function sectorFromBytes32(bytes32) {
  if (!bytes32 || /^0x0+$/.test(String(bytes32))) return null;
  try {
    return ethers.decodeBytes32String(bytes32);
  } catch {
    return null;
  }
}

async function resolveRole(address) {
  const lower = address.toLowerCase();
  if (ownerAddress && lower === ownerAddress) {
    return { role: "admin", sector: null };
  }
  const sectorBytes = await registry.reporterSector(address);
  const sector = sectorFromBytes32(sectorBytes);
  if (sector === "Sector_A" || sector === "Sector_B" || sector === "Sector_C") {
    return { role: "admin", sector };
  }
  return { role: "citizen", sector: null };
}

app.get("/health", async (_req, res) => {
  try {
    const block = await provider.getBlockNumber();
    res.json({ ok: true, block });
  } catch (err) {
    res.status(503).json({ ok: false, error: err.message });
  }
});

app.get("/auth/nonce", (req, res) => {
  const address = String(req.query.address || "").trim();
  if (!ethers.isAddress(address)) {
    res.status(400).json({ error: "invalid address" });
    return;
  }
  const nonce = makeNonce(address);
  res.json({ nonce, domain: siweDomain, chainId });
});

app.post("/auth/login", async (req, res) => {
  try {
    const { message, signature } = req.body || {};
    if (!message || !signature) {
      res.status(400).json({ error: "message and signature required" });
      return;
    }
    const siwe = new SiweMessage(message);
    const nonceState = nonces.get(siwe.nonce);
    if (!nonceState || nonceState.expiresAt <= Date.now()) {
      res.status(401).json({ error: "nonce invalid or expired" });
      return;
    }
    if (usedNonce.has(siwe.nonce)) {
      res.status(401).json({ error: "nonce already used" });
      return;
    }
    if (!allowedDomains.includes(siwe.domain) || Number(siwe.chainId) !== chainId) {
      res.status(401).json({ error: "domain/chain mismatch" });
      return;
    }
    const result = await siwe.verify({
      signature,
      nonce: siwe.nonce,
      domain: siwe.domain,
    });
    if (!result.success) {
      res.status(401).json({ error: "signature verification failed" });
      return;
    }
    const address = siwe.address.toLowerCase();
    if (nonceState.address !== address) {
      res.status(401).json({ error: "nonce address mismatch" });
      return;
    }
    nonces.delete(siwe.nonce);
    usedNonce.add(siwe.nonce);

    const auth = await resolveRole(address);
    const payload = {
      sub: address,
      role: auth.role,
      sector: auth.sector,
    };
    const token = jwt.sign(payload, jwtSecret, {
      expiresIn: jwtTtlSec,
      issuer: "hydroledger-relay",
      audience: "hydroledger-web",
    });
    res.json({
      token,
      role: auth.role,
      sector: auth.sector,
      expiresIn: jwtTtlSec,
    });
  } catch (err) {
    console.error("[relay] /auth/login failed:", err?.message || err);
    res.status(500).json({ error: "login failed" });
  }
});

const valveLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

function authMiddleware(req, res, next) {
  const raw = req.header("authorization") || "";
  const token = raw.startsWith("Bearer ") ? raw.slice(7) : "";
  if (!token) {
    res.status(401).json({ error: "missing token" });
    return;
  }
  try {
    const decoded = jwt.verify(token, jwtSecret, {
      issuer: "hydroledger-relay",
      audience: "hydroledger-web",
    });
    req.auth = decoded;
    next();
  } catch {
    res.status(401).json({ error: "invalid token" });
  }
}

app.post("/valve", valveLimiter, authMiddleware, (req, res) => {
  const auth = req.auth || {};
  if (auth.role !== "admin") {
    res.status(403).json({ error: "admin required" });
    return;
  }
  const command = req.body?.action;
  if (command !== "OPEN_VALVE" && command !== "CLOSE_VALVE") {
    res.status(400).json({ error: "invalid action" });
    return;
  }

  // Owner may act, but command topic requires an explicit sector.
  const sector = auth.sector || req.body?.sector;
  if (sector !== "Sector_A" && sector !== "Sector_B" && sector !== "Sector_C") {
    res.status(400).json({ error: "sector required" });
    return;
  }

  const nonce = randomNonce();
  const issuedAt = Math.floor(Date.now() / 1000);
  const requestedBy = String(auth.sub || "").toLowerCase();
  const canonical = `${sector}|${command}|${nonce}|${issuedAt}|${requestedBy}`;
  const sig = crypto.createHmac("sha256", hmacSecret).update(canonical).digest("hex");
  const envelope = { sector, command, nonce, issuedAt, requestedBy, sig };
  const topic = `valves/${sector}/command`;
  const client = getMqttClient(sector);
  client.publish(topic, JSON.stringify(envelope), { qos: 1, retain: false }, (err) => {
    if (err) {
      res.status(502).json({ error: "publish failed" });
      return;
    }
    res.json({ ok: true, nonce });
  });
});

app.listen(port, () => {
  console.log(`[relay] listening on :${port}`);
});
