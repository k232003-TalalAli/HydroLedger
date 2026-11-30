# HydroLedger — Project Description

**Companion:** See `DESIGN_HANDOVER.md` for UI/UX inventory. This file is the product and system story for design handover.

## Elevator pitch

HydroLedger monitors a small water-distribution network, closes a sector valve the moment it detects a leak or daily quota overrun, and records a tamper-evident audit trail on a private Hyperledger Besu blockchain.

Sensors (Node-RED today) publish L/min over MQTT. An edge aggregator decides when to protect the network. A React dashboard shows live state to citizens (read-only) and admins (can isolate/open the local sector valve).

> Golden rule: closing a valve never waits for the blockchain. Reopening does.

## Problem

| Concern | Approach |
|---------|----------|
| Leaks | Mass balance ΔQ = upstream − Σ downstream; if ΔQ > ε, close valve + ANOMALY_DETECTED |
| Quotas | Daily per-sector quota; exceed → close with QUOTA_EXCEEDED |
| Trust | Private Besu QBFT chain records state, alerts, snapshots |
| Safety vs latency | Close on MQTT first; reopen requires on-chain owner agreement |

Lab/FYP three-sector demo (short 10-minute days, simulated sensors, free gas)—not a production utility.

## Network

Upstream_Master feeds Sector_A / Sector_B / Sector_C. Each sector has upstream+downstream sensing, a valve, and a daily quota. Three Tailscale laptops each own one sector; Laptop A is contract owner and hosts extra Besu validators.

## Architecture

Node-RED → MQTT sensor/flow → Mosquitto → aggregator.js (EMA, leak/quota, CLOSE_VALVE first) → Besu WaterQuotaRegistry + WaterTelemetryLog. Dashboard polls chain ~1s and mirrors local MQTT via bridge. Admin Isolate/Open: MetaMask SIWE → relay → valve-gateway → MQTT. Laptop A owner-reset watches OPEN_VALVE and calls resetSector.

## Workflows the UI must support

1. Healthy: valves OPEN, ΔQ ~0, LIVE KPIs/topology/chart
2. Leak close-first: ΔQ > ε → MQTT close → on-chain closeCause=1 → awaiting owner reset (no auto-reopen on day rollover)
3. Quota exceed: closeCause=2 → can reopen on daily rollover
4. Admin isolate/open local sector only
5. Citizen: same truth, no Valves/Admin, no actuation

## Glossary

ΔQ, ε (default 5.0 L/min), closeCause 0/1/2, quota day 600s, snapshot (~4 min averages) vs live MQTT, reporter vs owner, ANOMALY_DETECTED / QUOTA_EXCEEDED / OWNER_RESET / DAILY_ROLLOVER, ×100 on-chain scaling.

## Roles

citizen (default) | admin (owner or on-chain reporter via SIWE). Local sector gating: only VITE_LOCAL_SECTOR_ID is actuable.

## Dashboard in scope

Live overview (KPIs, topology, flow, alerts), flow/alerts/quotas/ledger/reports pages, admin valves+config, CSV export, on-chain verify, chain-query. Never writes chain directly; never actuates remote sectors; threshold/quota writes stay on Laptop A CLIs.

## Paste brief for Claude Design

HydroLedger is a three-sector water-network lab demo: one upstream inlet feeds Sector_A/B/C. An edge aggregator watches MQTT flow sensors, closes a sector valve immediately on leak (ΔQ > ε) or quota overrun, then records the decision on private Hyperledger Besu. Reopening after a leak requires the contract owner; quota closes can clear on the next short demo day. The React dashboard is a control-room UI for admins (MetaMask) and a read-only status UI for citizens, merging live MQTT with on-chain truth. Design should clarify close-first protection, valve state, leak vs quota, and ledger trust—without inventing remote valve control or cloud features the system does not have.
