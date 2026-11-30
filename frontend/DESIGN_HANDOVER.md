# HydroLedger — UI/UX Design Handover Report

**Read first:** `PROJECT_DESCRIPTION.md` (what the product is). This file inventories the current UI/UX.

**Stack:** React + Vite + Tailwind + React Router + TanStack Query + uPlot. Tokens are CSS variables on `:root`.

**Source:** `frontend/apps/web/src`

## Visual language

Control-room / SCADA-adjacent: dense, near-black, sharp corners (card 4px, button 2px), thin borders, Instrument Sans + DM Mono, uppercase micro-labels. Status never by color alone—always shape + label (StatusGlyph).

## Themes (TopBar switcher)

| Token | Original | Deep Ocean |
|-------|----------|------------|
| bg | #0a0a0a | #07121f |
| surface | #161616 | #0e2236 |
| border | #2a2a2a | #1c3a55 |
| text | #ffffff | #eaf4ff |
| text-2 | #a0a0a0 | #8ab0c4 |
| accent | #ffc400 | #22d3ee |
| alert | #ffc400 | #ffb020 |

Accent = brand/interactive. Alert = hazard/leak/quota/critical. Original currently uses the same yellow for both; Deep Ocean splits them.

## StatusGlyph

normal hollow circle · warning triangle (alert) · critical diamond (alert) · offline/stale mono ×

## Shell

TopBar (Logo HYDROLEDGER, Theme, LIVE label, bell→alerts, role Chip, wallet) + Sidebar (role-filtered nav, collapses ≤1024px) + PageFade (~180ms). CriticalBanner exists but is not mounted.

## Routes

`/` Overview · `/flow` · `/alerts` · `/quotas` · `/ledger` · `/valves` (admin) · `/reports` · `/admin` (admin)

Citizen: overview, flow, alerts, quotas, ledger, reports. Admin adds valves + admin + acknowledge + isolate/open local sector.

## Overview (current decluttered stack)

1. KPIs (Upstream, Downstream, ΔQ, Active alerts, Sectors online) with count-up
2. TopologyMap — blueprint grid SVG pipes, flow dashes ∝ L/min, leak ripples, valve rotate + breath when closed, sector cards
3. LiveFlowChart (local sector)
4. AlertsPanel (unacked active; Acknowledge if admin)

Quotas / events / integrity removed from Overview (quotas page / ledger; IntegrityPanel currently unused on pages).

## Other pages (summary)

Flow: 3 sector cards + chart. Alerts: full list, Isolate/Open, Details modal, ActionToast. Quotas: QuotaBars (warn ≥90%, hazard at 100%). Ledger: VerifyModal (scan line), ChainQueryPanel, EventsFeed, snapshots table. Valves: ValveGlyph + Open confirm. Reports: CSV. Admin: read-only ε/day/registry/RPC.

## Motion meanings

flow-dash · leak-ripple · valve-open/closed · valve-breath · quota fill · KPI count-up · event-row-in · block-tick · verify-scan · page-enter · shimmer · pulse-critical. All honor prefers-reduced-motion.

## Components

Button primary/outline/ghost/danger · Card + hazard/critical · Chip · Modal · Skeleton · DataTable · Tooltip · ActionToast info/error.

## Design constraints to preserve

Shape+label status · accent vs alert split · close-first narrative · local-sector actuation only · mono L/min · role-gated nav · reduced-motion · dense operator Overview.
