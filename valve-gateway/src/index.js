const crypto = require("node:crypto");
const mqtt = require("mqtt");
const { resolveLocalSecret } = require("../../scripts/localSecrets");
require("dotenv").config();

const sectorId = process.env.SECTOR_ID || "Sector_C";
const commandBrokerUrl = process.env.COMMAND_BROKER_URL || "mqtt://127.0.0.1:1883";
const localBrokerUrl = process.env.LOCAL_BROKER_URL || "mqtt://127.0.0.1:1883";
const secret = resolveLocalSecret(process.env.COMMAND_HMAC_SECRET, "COMMAND_HMAC_SECRET");
const maxAgeSec = Number(process.env.MAX_COMMAND_AGE_SECONDS || 60);

const commandAuth = {
  username: process.env.COMMAND_BROKER_USER || undefined,
  password: process.env.COMMAND_BROKER_PASSWORD || undefined,
};
const localAuth = {
  username: process.env.LOCAL_BROKER_USER || undefined,
  password: process.env.LOCAL_BROKER_PASSWORD || undefined,
};

const seen = new Map(); // nonce -> ts(ms)
const topic = `valves/${sectorId}/command`;

function pruneSeen() {
  const now = Date.now();
  for (const [nonce, ts] of seen.entries()) {
    if (now - ts > 10 * 60 * 1000) seen.delete(nonce);
  }
  while (seen.size > 1000) {
    const first = seen.keys().next().value;
    seen.delete(first);
  }
}
setInterval(pruneSeen, 60000).unref();

function timingSafeEqualHex(a, b) {
  const aa = Buffer.from(String(a || ""), "hex");
  const bb = Buffer.from(String(b || ""), "hex");
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

function verifyEnvelope(env) {
  if (!env || typeof env !== "object") return "invalid JSON";
  const { sector, command, nonce, issuedAt, requestedBy, sig } = env;
  if (sector !== sectorId) return "wrong sector";
  if (command !== "OPEN_VALVE" && command !== "CLOSE_VALVE") return "invalid command";
  if (!nonce || typeof nonce !== "string") return "invalid nonce";
  if (!Number.isFinite(Number(issuedAt))) return "invalid issuedAt";
  if (!requestedBy || typeof requestedBy !== "string") return "invalid requestedBy";
  if (!sig || typeof sig !== "string") return "invalid signature";

  const now = Math.floor(Date.now() / 1000);
  const age = now - Number(issuedAt);
  if (age > maxAgeSec || age < -10) return "stale or future timestamp";
  if (seen.has(nonce)) return "replayed nonce";

  const canonical = `${sector}|${command}|${nonce}|${issuedAt}|${requestedBy.toLowerCase()}`;
  const expected = crypto.createHmac("sha256", secret).update(canonical).digest("hex");
  if (!timingSafeEqualHex(expected, sig)) return "bad signature";

  return null;
}

const local = mqtt.connect(localBrokerUrl, localAuth);
local.on("connect", () => {
  console.log(`[gateway] local mqtt connected ${localBrokerUrl}`);
});
local.on("error", (err) => {
  console.error("[gateway] local mqtt error:", err.message);
});

const cmd = mqtt.connect(commandBrokerUrl, commandAuth);
cmd.on("connect", () => {
  console.log(`[gateway] command mqtt connected ${commandBrokerUrl}`);
  cmd.subscribe(topic, { qos: 1 }, (err) => {
    if (err) {
      console.error("[gateway] subscribe failed:", err.message);
      return;
    }
    console.log(`[gateway] subscribed ${topic}`);
  });
});
cmd.on("error", (err) => {
  console.error("[gateway] command mqtt error:", err.message);
});

cmd.on("message", (_topic, payload) => {
  let env;
  try {
    env = JSON.parse(payload.toString("utf8"));
  } catch {
    console.warn("[gateway] rejected: invalid JSON payload");
    return;
  }
  const reject = verifyEnvelope(env);
  if (reject) {
    console.warn(`[gateway] rejected ${env?.command || "unknown"} ${env?.requestedBy || "?"}: ${reject}`);
    return;
  }

  seen.set(env.nonce, Date.now());
  const legacy = {
    command: env.command,
    reason: "UI_OPERATOR",
  };
  local.publish("actuation/valve", JSON.stringify(legacy), { qos: 1, retain: false }, (err) => {
    if (err) {
      console.error(`[gateway] publish failed ${env.command} ${env.requestedBy}:`, err.message);
      return;
    }
    console.log(`[gateway] accepted ${env.command} ${env.requestedBy} -> actuation/valve`);
  });
});
