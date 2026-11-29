/**
 * Per-laptop local secrets for relay + valve-gateway.
 * If JWT_SECRET / COMMAND_HMAC_SECRET are missing or placeholders,
 * load or create repo-root `.local-secrets.json` (gitignored).
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const PLACEHOLDERS = new Set(["", "change-me", "change-me-too"]);

function isPlaceholder(value) {
  return PLACEHOLDERS.has(String(value ?? "").trim());
}

function secretsFilePath() {
  return path.join(__dirname, "..", ".local-secrets.json");
}

function loadOrCreateSecrets() {
  const file = secretsFilePath();
  if (fs.existsSync(file)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed?.JWT_SECRET && parsed?.COMMAND_HMAC_SECRET) return parsed;
    } catch {
      // regenerate below
    }
  }
  const secrets = {
    JWT_SECRET: crypto.randomBytes(32).toString("hex"),
    COMMAND_HMAC_SECRET: crypto.randomBytes(32).toString("hex"),
  };
  fs.writeFileSync(file, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
  console.log(`[secrets] generated per-laptop secrets at ${file}`);
  return secrets;
}

function resolveLocalSecret(envValue, key) {
  if (!isPlaceholder(envValue)) return String(envValue);
  const secrets = loadOrCreateSecrets();
  const value = secrets[key];
  if (!value) {
    throw new Error(`[secrets] missing ${key} in .local-secrets.json`);
  }
  return value;
}

module.exports = {
  isPlaceholder,
  resolveLocalSecret,
  secretsFilePath,
};
