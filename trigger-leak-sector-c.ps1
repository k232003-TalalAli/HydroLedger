# Hold Sector_C leak for ~8s. Uses -f so Windows PowerShell cannot strip JSON quotes.
#
# Tip: pause/disable the Node-RED inject for Sector_C while this runs. If both publish,
# MQTT alternates ~20 L/min (sim) and 2.0 (leak) and the UI chart looks erratic.
$ErrorActionPreference = "Stop"
$pub = "C:\Program Files\mosquitto\mosquitto_pub.exe"
if (-not (Test-Path $pub)) {
  $cmd = Get-Command mosquitto_pub -ErrorAction SilentlyContinue
  if (-not $cmd) { throw "mosquitto_pub not found" }
  $pub = $cmd.Source
}

$tmp = Join-Path $env:TEMP "hydroledger-leak-sector-c.json"
[System.IO.File]::WriteAllText($tmp, '{"node_id":"Sector_C","flow_rate":2.0}')

Write-Host "Holding Sector_C at 2.0 L/min (~8s)..."
1..16 | ForEach-Object {
  & $pub -h 127.0.0.1 -p 1883 -t "sensor/flow" -f $tmp
  if ($LASTEXITCODE -ne 0) { Write-Host "pub failed exit=$LASTEXITCODE" }
  Start-Sleep -Milliseconds 500
}
Write-Host "Done. Aggregator should show ANOMALY_DETECTED / CLOSE_VALVE."
Remove-Item $tmp -Force -ErrorAction SilentlyContinue
