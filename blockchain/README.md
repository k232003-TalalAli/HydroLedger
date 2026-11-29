# Blockchain Behind Hydroledger (`blockchain/`)

The private **Hyperledger Besu** network that stores HydroLedger's audit trail: **4 QBFT validators on 3 laptops, linked by Tailscale**, chain ID **1338**, zero gas price. The smart contracts that run on it are in [`../hydro-contracts`](https://claude.ai/hydro-contracts/README.md); the system overview is in the [root README](https://claude.ai/README.md).

Daily start-up of a laptop and the first-time setup of Laptops B and C are also covered step by step in [`../Instructions.md`](https://claude.ai/Instructions.md). This file explains what is in this folder and how to run, check and repair your node.

---

## 1. What is in this folder

```text
blockchain/
├── besu-net/                  network definition (shared by all laptops)
│   ├── genesis.json           chain parameters + the 4 validators
│   ├── qbftConfigFile.json    the config the genesis was generated from (4 generated nodes)
│   ├── node1..node4/key       validator private keys (SECRET, gitignored)
│   └── static/static-nodes-N.json   peer list for node N (the other 3 enodes)
├── besu-setup/                how a laptop starts its node(s)
│   ├── docker-compose.yml     the Besu containers
│   ├── .env                   ACTIVE settings of THIS laptop (gitignored, copied from envs/)
│   └── envs/A.env B.env C.env per-laptop templates
├── chain-client/              small Node.js tool: status, send data, read data, dump chain
│   ├── chain.js
│   └── print_chain.js
└── set-ips.js                 one-time helper that fills IP_A / IP_B / IP_C placeholders
```

> `besu-net/node/key/` and `besu-net/static/static-nodes-.json/` are empty stray **directories** that Docker creates when `N1` is not set. They are not used and are safe to delete (a mount path that is a directory instead of a file is what causes the `genesis.json (Is a directory)` error, see Troubleshooting).

---

## 2. Network facts

|Item|Value|
|---|---|
|Consensus|QBFT, block period 2 s, request timeout 4 s, epoch 30000, one empty block per hour (`emptyblockperiodseconds: 3600`)|
|Chain ID|`1338`|
|Fork|`londonBlock: 0` only. Contracts must be compiled for `london` (no PUSH0)|
|Gas|`zeroBaseFee: true` in the genesis and `--min-gas-price=0` on every node. Wallets are **never funded**. Application transactions are legacy `type 0` with `gasPrice 0`|
|Validators|4 (node1 to node4). Blocks need **3 of 4 online**; Laptop A hosts two, so the chain halts if Laptop A is down|
|Image|`hyperledger/besu:latest` (not pinned)|
|Sync|`--sync-mode=FULL`, `--sync-min-peers=1`. A node that starts late downloads every missing block by itself|
|RPC|HTTP on the container's 8545, published on the host as `127.0.0.1` only (override with `RPC_BIND`). APIs `ETH,NET,WEB3,QBFT,ADMIN,TXPOOL`, CORS `all`, host allowlist `*` (so a browser dashboard on the same laptop can read it)|

### Who runs what

|Laptop|Env file|Containers|Host RPC|P2P port|Tailscale IP (current)|Used by|
|---|---|---|---|---|---|---|
|A (host, bootnode, contract owner)|`envs/A.env`|`hydro-node1` (bootnode, validator) and `hydro-node2`|8545 (node1), **8546 (node2)**|30303 (node1), 30304 (node2)|`100.73.180.43`|Sector_A uses **node2** (8546). node1 is not used by any sector or aggregator|
|B|`envs/B.env`|`hydro-node3`|8545|30303|`100.107.111.92`|Sector_B|
|C|`envs/C.env`|`hydro-node4`|8545|30303|`100.125.122.118`|Sector_C|

`besu-setup/.env` variables: `N1` (node number), `MY_IP` (this laptop's Tailscale IP, used as `--p2p-host`), `BOOTNODES_FLAG_1` (empty on node1, `--bootnodes=enode://...@<IP_A>:30303` elsewhere). Laptop A also has `N2`, `COMPOSE_PROFILES=two` (starts the second container, which is in compose profile `two`) and `BOOTNODES_FLAG_2`. Optional overrides: `P2P_PORT_1/2`, `RPC_PORT_1/2`, `RPC_BIND`.

Containers are named `hydro-node${N}`, chain data lives in Docker volumes `data1` / `data2`, and each container mounts `genesis.json`, `node${N}/key` and `static/static-nodes-${N}.json`.

---

## 3. Prerequisites (one-time, every laptop)

1. **Docker Desktop**, opened and fully running (https://www.docker.com/products/docker-desktop/).
2. **Tailscale**, signed in to the team's network and showing **Connected** (https://tailscale.com/download).
3. **Node.js** LTS (https://nodejs.org/), then reopen terminals.
4. The **full project** on your laptop (including `besu-net/` and your node's `key`). Do not rely on an incomplete copy.
5. **Firewall** (PowerShell as Administrator). Allow Besu P2P only from the Tailscale range:

```powershell
New-NetFirewallRule -DisplayName "Besu P2P TCP" -Direction Inbound -Protocol TCP -LocalPort 30303 -RemoteAddress 100.64.0.0/10 -Action Allow
New-NetFirewallRule -DisplayName "Besu P2P UDP" -Direction Inbound -Protocol UDP -LocalPort 30303 -RemoteAddress 100.64.0.0/10 -Action Allow
```

**Laptop A only**, also for the second node:

```powershell
New-NetFirewallRule -DisplayName "Besu P2P TCP 30304" -Direction Inbound -Protocol TCP -LocalPort 30304 -RemoteAddress 100.64.0.0/10 -Action Allow
New-NetFirewallRule -DisplayName "Besu P2P UDP 30304" -Direction Inbound -Protocol UDP -LocalPort 30304 -RemoteAddress 100.64.0.0/10 -Action Allow
```

"Rule already exists" is fine.

---

## 4. Start your node

Run from `blockchain/besu-setup`. **Laptop A must be started first**; B and C start after it is up.

```powershell
cd <repo>\blockchain\besu-setup

# 1. Pick YOUR settings file (replaces any .env left over from another laptop)
Copy-Item envs\A.env .env -Force     # Laptop A
Copy-Item envs\B.env .env -Force     # Laptop B
Copy-Item envs\C.env .env -Force     # Laptop C

# 2. Start
docker compose up -d
docker ps
```

`docker ps` must show `hydro-node3` (B), `hydro-node4` (C), or `hydro-node1` and `hydro-node2` (A) with status **Up**. Check the `.env` is yours: `Get-Content .env` shows `N1=3` on B, `N1=4` on C, `N1=1` and `N2=2` on A.

## 5. Check that it works and that you caught up

```powershell
cd <repo>\blockchain\chain-client
npm install            # first time only
node chain.js status
```

Good output has `rpc`, `block`, `peers` (at least 1) and 4 `validators`. Run it again every 10 to 20 seconds: `block` grows while your node downloads the blocks it missed, then it matches Laptop A's. **Compare block numbers with Laptop A** before starting the aggregator. Laptop A's second node answers on `RPC_URL=http://127.0.0.1:8546 node chain.js status` (PowerShell: `$env:RPC_URL="http://127.0.0.1:8546"; node chain.js status`).

## 6. Stop

```powershell
cd <repo>\blockchain\besu-setup
docker compose down        # keeps the chain data
```

> **Never run `docker compose down -v`.** `-v` deletes the Docker volume, i.e. your copy of the chain (it re-downloads, but only if the other validators are healthy). The single exception is the "is a directory" repair below.

---

## 7. `chain-client` tool

Small ethers-based client (`ethers` pinned to 6.13.4). It talks to **this laptop's node** (`RPC_URL`, default `http://127.0.0.1:8545`, chain ID 1338).

```powershell
node chain.js status                       # { rpc, block, peers, validators }
node chain.js send '{"hello":"world"}'     # put any JSON on-chain as a data-only transaction, waits for mining
node chain.js read 0x<txHash>              # read that JSON back
node print_chain.js                        # list every block and its transactions
```

`send` uses a random wallet unless `PRIVATE_KEY` is set. Gas is free, so any key works. This tool is for checking the chain; the application itself writes through the contracts (aggregator, Hardhat scripts).

## 8. If a Tailscale IP changes

`set-ips.js <IP_A> <IP_B> <IP_C>` replaces the text placeholders `IP_A`, `IP_B`, `IP_C` in `besu-net/static/*` and `besu-setup/envs/*`. Those placeholders are **already replaced** in this repository, so running it now prints "nothing to replace". After an IP change, edit by hand:

- `besu-setup/envs/*.env`: `MY_IP` of that laptop and the host part of the `--bootnodes=enode://...@IP:30303` flag (if Laptop A changed);
- `besu-net/static/static-nodes-*.json`: the host part of every enode that points at the changed laptop (node2 uses port 30304).

Then on each laptop re-copy its env file to `.env` (step 4), `docker compose down` and `docker compose up -d`. Also update anything that points at the old IP elsewhere in the project (for example the broker addresses used by `middleware/owner-reset.js`).

---

## 9. Troubleshooting

|Symptom|Cause and fix|
|---|---|
|`ECONNREFUSED 127.0.0.1:8545`|Your node is not running or not ready. `docker ps -a`, then `docker logs hydro-node3` (`hydro-node4` on C, `hydro-node1` / `hydro-node2` on A)|
|`peers` stays 0|Tailscale disconnected, Laptop A not started first, wrong `.env` in `besu-setup`, firewall rules not created as Administrator, or a Tailscale IP changed (section 8)|
|`block` does not catch up|The chain needs 3 of 4 validators. Check Laptop A and the other laptop are up|
|`genesis.json (Is a directory)` or "not a directory" mount error|A mounted path became a folder. Make sure `besu-net\genesis.json`, `besu-net\node3\key` (or `node4`, `node1`/`node2`) and `besu-net\static\static-nodes-3.json` (or `-4`, `-1`/`-2`) are real **files**. Delete any same-named folders, copy the real files from Laptop A, then `docker compose down -v` and `docker compose up -d`. This is the only case where `-v` is acceptable|
|Wrong person / wrong env|Delete `besu-setup\.env`, copy the right file from `envs\`, `docker compose down`, `docker compose up -d`|

## 10. Security notes

- `besu-net/nodeN/key` are **validator identities**. Never share them, never commit them (they are in `.gitignore`), never use them as `PRIVATE_KEY` or `OWNER_PRIVATE_KEY` of the application.
- RPC is published on `127.0.0.1` only. Do not change `RPC_BIND` to a public address; Besu's RPC here has no authentication and the `ADMIN` API enabled.
- P2P is reachable only from the Tailscale range through the firewall rules in section 3.