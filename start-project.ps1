# HydroLedger local stack.
#
#   .\start-project.ps1                  full stack (laptops B and C)
#   .\start-project.ps1 -Owner           laptop A: also run owner-reset.js
#   .\start-project.ps1 -Secure          laptop A: owner-reset.js in secure mode
#   .\start-project.ps1 -Frontend        bridge + web only
#   .\start-project.ps1 -Backend         broker, Node-RED, aggregator, relay, valve-gateway
#   .\start-project.ps1 -Backend -Secure owner-reset as well (secure). -Owner works the same way.
#
# The aggregator runs in this window. Every other process is hidden.
# Ctrl+C, or the aggregator exiting, stops those processes. Besu containers keep running.

param(
  [string]$BackendRoot = "",
  [string]$FrontendRoot = "",
  [switch]$Owner,
  [switch]$Secure,
  [switch]$Frontend,
  [switch]$Backend
)

$ErrorActionPreference = "Stop"

if ($Frontend -and $Backend) {
  Write-Host "-Frontend and -Backend cannot be used together. Run with neither flag to start the full stack." -ForegroundColor Red
  exit 1
}

# Neither flag means the full stack. -Frontend skips backend services. -Backend skips the web app.
$RunBackend = -not $Frontend
$RunFrontend = -not $Backend
$RunOwnerReset = $RunBackend -and ($Owner -or $Secure)

if (-not $BackendRoot) {
  $BackendRoot = $PSScriptRoot
}
if (-not $FrontendRoot) {
  $FrontendRoot = Join-Path $PSScriptRoot "frontend"
}

$BrokerDir = Join-Path $BackendRoot "broker"
$MiddlewareDir = Join-Path $BackendRoot "middleware"
$RelayDir = Join-Path $BackendRoot "relay"
$ValveGatewayDir = Join-Path $BackendRoot "valve-gateway"
$BesuSetupDir = Join-Path $BackendRoot "blockchain\besu-setup"
$LogDir = Join-Path $BackendRoot "logs"
$Conf = Join-Path $BrokerDir "mosquitto.conf"
$MosquittoExe = "C:\Program Files\mosquitto\mosquitto.exe"
$FrontendEnv = Join-Path $FrontendRoot ".env"
$FrontendEnvExample = Join-Path $FrontendRoot ".env.example"

if (-not (Test-Path $BackendRoot)) {
  throw "Backend folder not found: $BackendRoot"
}

# Children are placed in a job that dies with this process, so closing the window
# also stops hidden processes. Docker is never added to the job.
$script:JobReady = $false
try {
  if (-not ("HydroLedgerChildJob" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class HydroLedgerChildJob {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);
    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr hJob, int JobObjectInfoClass, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr hObject);

    const int JobObjectExtendedLimitInformation = 9;
    const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;
    const uint PROCESS_TERMINATE = 0x0001;
    const uint PROCESS_SET_QUOTA = 0x0100;
    static IntPtr handle;
    public static readonly ManualResetEventSlim Stopped = new ManualResetEventSlim(false);

    public static void ArmCtrlC() {
        Console.CancelKeyPress += (sender, e) => {
            e.Cancel = true;
            Stopped.Set();
        };
    }

    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public long Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    public static bool Start() {
        handle = CreateJobObject(IntPtr.Zero, null);
        if (handle == IntPtr.Zero) return false;
        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        int length = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        IntPtr ptr = Marshal.AllocHGlobal(length);
        try {
            Marshal.StructureToPtr(info, ptr, false);
            return SetInformationJobObject(handle, JobObjectExtendedLimitInformation, ptr, (uint)length);
        } finally {
            Marshal.FreeHGlobal(ptr);
        }
    }

    public static void Track(int pid) {
        if (handle == IntPtr.Zero) return;
        IntPtr proc = OpenProcess(PROCESS_TERMINATE | PROCESS_SET_QUOTA, false, pid);
        if (proc == IntPtr.Zero) return;
        try { AssignProcessToJobObject(handle, proc); }
        finally { CloseHandle(proc); }
    }
}
"@
  }
  $script:JobReady = [HydroLedgerChildJob]::Start()
}
catch {
  $script:JobReady = $false
}

$script:Tracked = @()
$script:CleanupDone = $false

function Stop-SimulationProcesses {
  if ($script:CleanupDone) { return }
  $script:CleanupDone = $true
  Write-Host ""
  Write-Host "Stopping simulation. Please wait .." -ForegroundColor Yellow
  foreach ($proc in @($script:Tracked)) {
    if (-not $proc) { continue }
    try {
      if (-not $proc.HasExited) {
        & cmd.exe /c "taskkill /PID $($proc.Id) /T /F >nul 2>&1"
      }
    }
    catch { }
  }
}

function Register-ChildProcess {
  param([System.Diagnostics.Process]$Process)
  if (-not $Process) { return }
  $script:Tracked += $Process
  if ($script:JobReady) {
    try { [HydroLedgerChildJob]::Track($Process.Id) } catch { }
  }
}

function Wait-ForStop {
  param([System.Diagnostics.Process]$Process)
  $canHook = $false
  try {
    [HydroLedgerChildJob]::ArmCtrlC()
    $canHook = $true
  }
  catch { }
  while ($true) {
    if ($Process -and $Process.HasExited) { break }
    if ($canHook -and [HydroLedgerChildJob]::Stopped.IsSet) { break }
    Start-Sleep -Milliseconds 400
  }
}

function Start-SilentCommand {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][string]$Command,
    [Parameter(Mandatory = $true)][string]$LogFile
  )
  $proc = Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -PassThru -ArgumentList @(
    "-NoProfile",
    "-NonInteractive",
    "-WindowStyle", "Hidden",
    "-ExecutionPolicy", "Bypass",
    "-Command", $Command
  )
  Register-ChildProcess -Process $proc
  Start-Sleep -Milliseconds 600
  if ($proc.HasExited) {
    Write-Host "WARNING: $Name exited immediately. See $LogFile" -ForegroundColor Yellow
  }
  else {
    Write-Host "Started $Name (hidden). Log: $LogFile" -ForegroundColor DarkGray
  }
  return $proc
}

Write-Host "Backend root:  $BackendRoot" -ForegroundColor Cyan
Write-Host "Frontend root: $FrontendRoot" -ForegroundColor Cyan
$modeLabel = if ($Frontend) { "frontend only" } elseif ($Backend) { "backend only" } else { "full stack" }
if ($Secure) { $modeLabel += ", owner-reset secure" }
elseif ($Owner) { $modeLabel += ", owner-reset" }
Write-Host "Mode: $modeLabel" -ForegroundColor Cyan

if ($Owner -and $Secure) {
  Write-Host "-Owner and -Secure were both set. owner-reset will run in secure mode." -ForegroundColor Yellow
}
if (($Owner -or $Secure) -and -not $RunBackend) {
  Write-Host "-Frontend does not start owner-reset. -Owner/-Secure ignored." -ForegroundColor Yellow
}

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# --- Besu. Leave containers alone when they are already up. ---
$docker = Get-Command docker -ErrorAction SilentlyContinue
if (-not $docker) {
  Write-Host "Docker not found on PATH. Skipping Besu. Start Docker Desktop and re-run if you need the chain." -ForegroundColor Yellow
}
elseif (-not (Test-Path $BesuSetupDir)) {
  Write-Host "Besu setup folder missing: $BesuSetupDir. Skipping Docker." -ForegroundColor Yellow
}
elseif (-not (Test-Path (Join-Path $BesuSetupDir ".env"))) {
  Write-Host "WARNING: $BesuSetupDir\.env is missing. Skipping docker compose. Copy envs\A.env, envs\B.env, or envs\C.env to .env first." -ForegroundColor Yellow
}
else {
  Push-Location $BesuSetupDir
  try {
    $running = @(& docker compose ps --status running -q 2>$null | ForEach-Object { "$_".Trim() } | Where-Object { $_ -match '^[0-9a-f]+$' })
    $exited = @(& docker compose ps --status exited -q 2>$null | ForEach-Object { "$_".Trim() } | Where-Object { $_ -match '^[0-9a-f]+$' })
    if ($running.Count -gt 0 -and $exited.Count -eq 0) {
      Write-Host "Besu nodes already running. Skipping docker compose." -ForegroundColor Green
    }
    else {
      Write-Host "Starting Besu (docker compose up -d)..." -ForegroundColor Cyan
      & docker compose up -d
      if ($LASTEXITCODE -ne 0) {
        Write-Host "docker compose failed (is Docker Desktop running?). Continuing with the other services..." -ForegroundColor Yellow
      }
      else {
        Write-Host "Besu containers started. Check: docker ps" -ForegroundColor Green
      }
    }
  }
  finally {
    Pop-Location
  }
}

try {
  if ($RunBackend) {
    if (-not (Test-Path $Conf)) {
      throw "Missing mosquitto.conf at $Conf"
    }
    if (-not (Test-Path (Join-Path $MiddlewareDir "aggregator.js"))) {
      throw "Missing aggregator.js in $MiddlewareDir"
    }
    if (-not (Test-Path (Join-Path $MiddlewareDir ".env"))) {
      Write-Host "WARNING: $MiddlewareDir\.env is missing. Copy your sector template before the aggregator can write on-chain." -ForegroundColor Yellow
    }
    if (-not (Test-Path $MosquittoExe)) {
      $cmd = Get-Command mosquitto -ErrorAction SilentlyContinue
      if ($cmd) { $MosquittoExe = $cmd.Source }
      else { throw "Mosquitto not found. Install it or add it to PATH." }
    }
    $nodeRed = Get-Command node-red -ErrorAction SilentlyContinue
    if (-not $nodeRed) {
      throw "node-red not found. Install with: npm install -g --unsafe-perm node-red"
    }
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) { throw "node not found" }

    if ($RunOwnerReset) {
      if (-not (Test-Path (Join-Path $MiddlewareDir "owner-reset.js"))) {
        throw "Missing owner-reset.js in $MiddlewareDir"
      }
    }

    try {
      $svc = Get-Service mosquitto -ErrorAction SilentlyContinue
      if ($svc -and $svc.Status -eq "Running") {
        Write-Host "Stopping Windows 'mosquitto' service so port 1883 is free..." -ForegroundColor Yellow
        Stop-Service mosquitto -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 1
      }
    }
    catch {
      Write-Host "Could not stop the mosquitto service. Run as Admin if port 1883 is busy." -ForegroundColor Yellow
    }

    $mosquittoLog = Join-Path $LogDir "mosquitto.log"
    $nodeRedLog = Join-Path $LogDir "node-red.log"
    $relayLog = Join-Path $LogDir "relay.log"
    $valveLog = Join-Path $LogDir "valve-gateway.log"
    $ownerLog = Join-Path $LogDir "owner-reset.log"
    $profile = $env:USERPROFILE

    Start-SilentCommand -Name "Mosquitto" -LogFile $mosquittoLog -Command `
      "& '$MosquittoExe' -c '$Conf' -v *> '$mosquittoLog'"

    Start-SilentCommand -Name "Node-RED" -LogFile $nodeRedLog -Command `
      "Set-Location -LiteralPath '$profile'; node-red *> '$nodeRedLog'"

    $relayEntry = Join-Path $RelayDir "src\index.js"
    if (Test-Path $relayEntry) {
      Start-SilentCommand -Name "Relay" -LogFile $relayLog -Command `
        "Set-Location -LiteralPath '$RelayDir'; & '$node' '$relayEntry' *> '$relayLog'"
    }
    else {
      Write-Host "WARNING: relay entry missing at $relayEntry" -ForegroundColor Yellow
    }

    $valveEntry = Join-Path $ValveGatewayDir "src\index.js"
    if (Test-Path $valveEntry) {
      Start-SilentCommand -Name "Valve gateway" -LogFile $valveLog -Command `
        "Set-Location -LiteralPath '$ValveGatewayDir'; & '$node' '$valveEntry' *> '$valveLog'"
    }
    else {
      Write-Host "WARNING: valve-gateway entry missing at $valveEntry" -ForegroundColor Yellow
    }

    if ($RunOwnerReset) {
      $ownerArg = ""
      if ($Secure) { $ownerArg = " secure" }
      Start-SilentCommand -Name "owner-reset" -LogFile $ownerLog -Command `
        "Set-Location -LiteralPath '$MiddlewareDir'; & '$node' 'owner-reset.js'$ownerArg *> '$ownerLog'"
    }
  }

  if ($RunFrontend) {
    if (-not (Test-Path $FrontendRoot)) {
      throw "Frontend folder not found: $FrontendRoot"
    }
    $pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
    if (-not $pnpm) {
      throw "pnpm not found. Install with: npm install -g pnpm"
    }
    if (-not (Test-Path $FrontendEnv)) {
      if (Test-Path $FrontendEnvExample) {
        Copy-Item $FrontendEnvExample $FrontendEnv
        Write-Host "Created frontend\.env from .env.example. Set VITE_LOCAL_SECTOR_ID if needed." -ForegroundColor Yellow
      }
      else {
        Write-Host "WARNING: No frontend\.env or .env.example. Vite may miss RPC/bridge URLs." -ForegroundColor Yellow
      }
    }

    $nm = Join-Path $FrontendRoot "node_modules"
    if (-not (Test-Path $nm)) {
      Write-Host "frontend/node_modules missing. Running pnpm install..." -ForegroundColor Cyan
      Push-Location $FrontendRoot
      try {
        & pnpm install
        if ($LASTEXITCODE -ne 0) { throw "pnpm install failed" }
      }
      finally {
        Pop-Location
      }
    }

    Write-Host "Building @hydroledger/shared..." -ForegroundColor Cyan
    Push-Location $FrontendRoot
    try {
      & pnpm --filter @hydroledger/shared build
      if ($LASTEXITCODE -ne 0) { throw "pnpm --filter @hydroledger/shared build failed" }
    }
    finally {
      Pop-Location
    }

    $bridgeLog = Join-Path $LogDir "bridge.log"
    $webLog = Join-Path $LogDir "web.log"
    Start-SilentCommand -Name "Bridge" -LogFile $bridgeLog -Command `
      "Set-Location -LiteralPath '$FrontendRoot'; pnpm --filter '@hydroledger/bridge' dev *> '$bridgeLog'"
    Start-SilentCommand -Name "Web" -LogFile $webLog -Command `
      "Set-Location -LiteralPath '$FrontendRoot'; pnpm --filter '@hydroledger/web' dev *> '$webLog'"

    Start-Sleep -Seconds 2
    Start-Process "http://localhost:5173/"
  }

  Write-Host ""
  Write-Host "Stack is up. Hidden logs are in $LogDir" -ForegroundColor Green
  Write-Host "Ctrl+C stops every process started here. Besu containers keep running." -ForegroundColor Green
  Write-Host "To stop Besu later:  cd blockchain\besu-setup; docker compose down" -ForegroundColor DarkGray
  Write-Host ""

  if ($RunBackend) {
    try { $Host.UI.RawUI.WindowTitle = "HydroLedger Aggregator" } catch { }
    Write-Host "Aggregator running in this window." -ForegroundColor Green
    Write-Host ""
    $agg = Start-Process -FilePath $node -ArgumentList @("aggregator.js") -WorkingDirectory $MiddlewareDir -NoNewWindow -PassThru
    Register-ChildProcess -Process $agg
    Wait-ForStop -Process $agg
  }
  else {
    try { $Host.UI.RawUI.WindowTitle = "HydroLedger Frontend" } catch { }
    Write-Host "Frontend is running hidden. This window is waiting. Press Ctrl+C to stop it." -ForegroundColor Green
    Wait-ForStop
  }
}
finally {
  Stop-SimulationProcesses
}
