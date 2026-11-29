# MQTT Broker (`broker/`)

**Eclipse Mosquitto 2.x**, one broker **per laptop**. It carries real-time sector telemetry (`sensor/flow`) and valve commands (`actuation/valve`). Each laptop (A, B, C) is a self-contained sector with its own broker, Node-RED, aggregator and dashboard bridge, so nothing is shared between laptops by default and sensor names only need to be unique within one laptop. System overview: [root README](https://claude.ai/README.md).

The only file here besides this README is `mosquitto.conf`.

---

## 1. Who connects to a broker

|Client|Where it runs|Subscribes|Publishes|
|---|---|---|---|
|Node-RED simulation (or ESP32 sensors)|same laptop|`actuation/valve` (debug)|`sensor/flow`, `actuation/valve` (reset button)|
|Aggregator (`middleware/aggregator.js`)|same laptop|`sensor/flow`, `actuation/valve`|`actuation/valve` (`CLOSE_VALVE`, `OPEN_VALVE`), `sensor/flow` (zero readings after a close)|
|Dashboard bridge (`frontend/apps/bridge`)|same laptop|`sensor/flow`, `actuation/valve`|whatever the browser asks, in practice `actuation/valve` (`OPEN_VALVE`)|
|`middleware/owner-reset.js`|**Laptop A only**|`actuation/valve` on A's broker **and on B's and C's brokers over Tailscale**|nothing|

## 2. Listener configuration

The shipped `mosquitto.conf` starts with `per_listener_settings true` (it **must** be the first setting) and has one active listener:

```conf
listener 1883 127.0.0.1
allow_anonymous true
```

That is loopback only: nothing outside the laptop can reach it and no firewall rule is needed.

**Laptops B and C** must let Laptop A's `owner-reset.js` subscribe to their broker. Until that is done the automatic owner reset cannot see their "open valve" requests. The team's setup (see [`../Instructions.md`](https://claude.ai/Instructions.md), step 5a) is:

1. In this laptop's `mosquitto.conf` change `listener 1883 127.0.0.1` to `listener 1883 0.0.0.0`.
2. Allow the port **from the Tailscale range only** (Administrator PowerShell):

```powershell
New-NetFirewallRule -DisplayName "Mosquitto Tailnet" -Direction Inbound -Protocol TCP -LocalPort 1883 -RemoteAddress 100.64.0.0/10 -Action Allow
```

A tighter variant is to bind the listener to this laptop's Tailscale address instead of `0.0.0.0` (the **OPTIONAL 1** block in the file; start Tailscale first, find the address with `tailscale ip -4`, uncomment the block and add the firewall rule above). The broker is anonymous, so the firewall rule and Tailscale membership are the only access control; never open 1883 to other networks.

If you do not want any broker open to the network, run `node owner-reset.js secure` on Laptop A (it then watches only Sector_A) and reset Sectors B and C with `reset-sector.js` from `hydro-contracts`.

> `mosquitto.conf` is listed in the root `.gitignore`, so each laptop keeps its own edited copy. After pulling, check that your listener line is still what you want.

---

## 3. Install Mosquitto (Windows)

1. Download the **Windows 64-bit installer** (`mosquitto-2.x.x-install-windows-x64.exe`) from https://mosquitto.org/download/ and run it with defaults (keep **Service** ticked).
2. Add `C:\Program Files\mosquitto` to the system **Path** (Win + S, "Edit the system environment variables", Environment Variables, System variables, Path, Edit, New). Restart open terminals.
3. If an older setup opened port 1883 to every network profile, delete that rule once (Administrator PowerShell):

```powershell
Remove-NetFirewallRule -DisplayName "Mosquitto MQTT (Port 1883)" -ErrorAction SilentlyContinue
```

## 4. Run the broker

The installer registers a background Windows **service** that already uses port 1883. Stop it and make it manual once (Administrator PowerShell):

```powershell
Stop-Service mosquitto -ErrorAction SilentlyContinue
Set-Service mosquitto -StartupType Manual
```

Then start Mosquitto with this folder's config (the full path works even when `mosquitto` is not on the Path):

```powershell
cd <repo>\broker
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto.conf -v
```

Expected output: `Config loaded from mosquitto.conf.`, `Opening ipv4 listen socket on port 1883.`, `mosquitto version 2.x.x running`. If you see `Address already in use`, the service or another Mosquitto is still running. If Mosquitto refuses to start, check that `per_listener_settings true` is still the first setting.

## 5. Verify (publish and subscribe)

**Window 1:**

```powershell
mosquitto_sub -h 127.0.0.1 -p 1883 -t "sensor/flow" -v
```

**Window 2:**

```powershell
'{"node_id":"test","flow_rate":20.0}' | mosquitto_pub -h 127.0.0.1 -p 1883 -t "sensor/flow" -s
```

Window 1 prints `sensor/flow {"node_id":"test","flow_rate":20.0}`.

---

## 6. Active MQTT topics

|Topic|Publisher|Subscriber|Payload|
|:--|:--|:--|:--|
|`sensor/flow`|Node-RED / ESP32 sensors|Aggregator, dashboard bridge|`{"node_id": "Sector_B", "flow_rate": 20.0}`|
|`sensor/flow`|Aggregator (after a close)|Aggregator itself, dashboard bridge|`{"node_id": "Upstream_Master", "flow_rate": 0}` and one zero message per downstream sensor, so consumers stop showing a live waterfall|
|`actuation/valve`|Aggregator|ESP32 relay, Node-RED debug, bridge, `owner-reset.js`|`{"command": "CLOSE_VALVE", "reason": "ANOMALY_DETECTED"}` or `"QUOTA_EXCEEDED"`|
|`actuation/valve`|Aggregator, Node-RED button, dashboard, operator|ESP32 relay, aggregator, bridge, `owner-reset.js`|`{"command": "OPEN_VALVE"}`, with `"reason": "OWNER_RESET"` or `"DAILY_ROLLOVER"` when the aggregator itself publishes it|

`OPEN_VALVE` **without** a reason (Node-RED button, dashboard, `mosquitto_pub`) is a reset request: the aggregator clears its local lock and `owner-reset.js` (if running on Laptop A) reopens the sector on-chain. The two reasons above are only ever set by the aggregator, so every consumer ignores them as echoes of an action already applied.

Readings with `flow_rate < 0` or `>= 500`, or non-numeric values, are dropped by the aggregator. The leak reason is `ANOMALY_DETECTED` everywhere (it was never `LEAK_DETECTED`).

---

## 7. Why `per_listener_settings true` is the first line

Mosquitto 2.x applies `allow_anonymous`, `password_file` and `acl_file` globally unless `per_listener_settings true` is set. With it set, each of those lines belongs to the **listener declared just above it**, so the loopback listener can stay anonymous while a LAN listener demands a password. The option must be the first setting in the file: if it comes after `allow_anonymous` (or any other security line) Mosquitto refuses to start.

## 8. Optional: real ESP32 devices on the Wi-Fi LAN

Real ESP32s sit on the Wi-Fi LAN and are **not on Tailscale**, and the loopback listener cannot be reached from the LAN. The **OPTIONAL 2** block adds a LAN listener on its own port (**1884**) that requires a user name and password plus an ACL:

|User|May write|May read|
|:--|:--|:--|
|`sensor` (the ESP32s)|`sensor/flow`|`actuation/valve`|
|`aggregator`|`actuation/valve`|`sensor/flow`|

Steps (the same ones are in the comments of `mosquitto.conf`):

1. Create the password file in this folder (`-c` creates the file, so use it for the first user only):

```powershell
mosquitto_passwd -c passwords.txt sensor
mosquitto_passwd passwords.txt aggregator
```

2. Create `acl.conf` next to it:

```text
user sensor
topic write sensor/flow
topic read actuation/valve

user aggregator
topic read sensor/flow
topic write actuation/valve
```

3. Open the port for the local subnet on the **Private** profile only (Administrator PowerShell):

```powershell
New-NetFirewallRule -DisplayName "Mosquitto MQTT LAN" -Direction Inbound -Protocol TCP -LocalPort 1884 -RemoteAddress LocalSubnet -Profile Private -Action Allow
```

4. Put this laptop's LAN address in `listener 1884 192.168.x.x` (from `ipconfig`), uncomment the block and restart Mosquitto.
5. Point each ESP32 at `<laptop LAN IP>:1884` with the `sensor` user.

> The aggregator and the bridge currently connect to `mqtt://127.0.0.1:1883` anonymously. If you make that listener require a password you must add credentials to them; the optional LAN block as written keeps the loopback listener anonymous.
> 
> `passwords.txt` and `acl.conf` hold credentials and are **not** in `.gitignore`. Do not commit them.