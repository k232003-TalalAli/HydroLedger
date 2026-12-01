# HydroLedger Frontend

Backend setup (Besu, Mosquitto, Node-RED, aggregator) is in the **repo root** [`README.md`](../README.md) and [`Instructions.md`](../Instructions.md). Start that first.

## Start the dashboard

From this `frontend/` folder:

```powershell
npm install -g pnpm
pnpm install
copy .env.example .env
```

Edit `.env` for your laptop:

- `VITE_LOCAL_SECTOR_ID` — `Sector_A`, `Sector_B`, or `Sector_C`
- `VITE_REGISTRY_ADDRESS` / `VITE_TELEMETRY_ADDRESS` — match `hydro-contracts/deployments/besu.json`
- `VITE_RELAY_URL=http://127.0.0.1:4000` — wallet auth relay **and** Ledger chain-query API

Then:
close and re open terminal
```powershell
pnpm --filter @hydroledger/shared build
pnpm --filter @hydroledger/bridge dev
pnpm --filter @hydroledger/web dev
```

Open http://localhost:5173

- Bridge: `ws://127.0.0.1:8787` ↔ MQTT `1883`
- Web reads Besu via ethers (private chain)
- Ledger **Chain query** panel needs the relay running (`cd ../relay; npm start`) — same queries as `hydro-contracts` `chain-query.js`

## Wallet auth + admin (Laptop A / B / C)

Same on every laptop. Only the sector id changes.

| Laptop | Sector id |
| --- | --- |
| A | `Sector_A` |
| B | `Sector_B` |
| C | `Sector_C` |

### For other sectors: what to read / replicate

1. **This file** — `frontend/README.md`
2. **Base stack** — root `README.md` and `Instructions.md`
3. **Env templates** (do not copy someone else’s secret `.env` files):
   - `relay/.env.example` → `relay/.env`
   - `valve-gateway/.env.example` → `valve-gateway/.env`
   - `frontend/.env.example` → `frontend/.env`
4. **Your laptop’s sector key** — only from **your** `middleware/.env` (`PRIVATE_KEY` / `SECTOR_ID`)


### Per-laptop env (only these)

| File | Set to |
| --- | --- |
| `middleware/.env` | `SECTOR_ID=Sector_A` or `B` / `C` |
| `frontend/.env` | `VITE_LOCAL_SECTOR_ID=` same; `VITE_RELAY_URL=http://127.0.0.1:4000` |
| `valve-gateway/.env` | `SECTOR_ID=` same |


### Start relay + valve-gateway

1. Start HydroLedger stack (broker, aggregator, bridge, web, Besu).
2. Start relay:
   - in `relay/`: `copy .env.example .env`
   - confirm local defaults (`RPC_URL`, `REGISTRY_ADDRESS`, `OWNER_ADDRESS`)
   - leave `JWT_SECRET=change-me` and `COMMAND_HMAC_SECRET=change-me-too` (auto-generated into repo-root `.local-secrets.json` on first start)
   - `npm install` then `npm start`
3. Start gateway:
   - in `valve-gateway/`: `copy .env.example .env`
   - set `SECTOR_ID=Sector_X` (this laptop)
   - leave `COMMAND_HMAC_SECRET=change-me-too` (loads the same auto file as relay)
   - `npm install` then `npm start`
4. Restart the web dev server if you just added `VITE_RELAY_URL`.

Each laptop gets its own `.local-secrets.json` (gitignored). A/B/C do not share these for the local demo.

### Admin login (MetaMask)

Admin is decided by **wallet address**, not by which PC you are on.

| Wallet | Role |
| --- | --- |
| Owner/deployer `0x837C669BC2d402cac4Ef70555B17adbFa41eB31b` | admin |
| Sector_A / Sector_B / Sector_C reporter (registered on-chain) | admin |
| Any other address | citizen |

Relay checks: signed address vs `OWNER_ADDRESS`, else `WaterQuotaRegistry.reporterSector(address)` on Besu.

Steps:

1. MetaMask → **Add wallet → Import an account → Private key**
2. Paste this laptop’s reporter key from `middleware/.env` (`PRIVATE_KEY=...`)
3. Open `http://localhost:5173` → **Connect Wallet**
4. Select only the imported account → approve → **Confirm** signature
5. Top bar should show **ADMIN**

