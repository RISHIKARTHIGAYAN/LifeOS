<#
.SYNOPSIS
    Display current status of LifeOS local services, health endpoints, database, storage, and backups.
#>
[CmdletBinding()]
param(
    [int]$BackendPort = 0,
    [int]$FrontendPort = 3100
)

$RepoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "lib\lifeos-common.ps1")

$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$PidDir = Join-Path $RepoRoot "runtime\pids"
$LogDir = Join-Path $RepoRoot "runtime\logs"
$BackupDir = Join-Path $RepoRoot "backups"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"

$BackendPort = Resolve-LifeOSBackendPort -FrontendDir $FrontendDir -OverridePort $BackendPort
$hasUnhealthy = $false
$runningCount = 0

Write-Host "=== LifeOS Local Status ==="

# PostgreSQL connectivity & database name
if (Test-Path $PythonExe) {
    $dbOut = & $PythonExe -c "import asyncio, os, sqlalchemy as sa, sys; os.chdir(r'$BackendDir'); sys.path.insert(0, r'$BackendDir'); from sqlalchemy.ext.asyncio import create_async_engine; from app.core.config import get_settings
async def main():
    s = get_settings()
    e = create_async_engine(s.database_url)
    try:
        async with e.connect() as c:
            r = await c.execute(sa.text('SELECT current_database()'))
            print('OK|' + str(r.scalar()) + '|' + str(s.local_storage_dir))
    except Exception as ex:
        print('ERR|' + ex.__class__.__name__ + '|' + str(s.local_storage_dir))
    await e.dispose()
asyncio.run(main())" 2>$null
    if ($dbOut -match '^OK\|([^|]+)\|(.*)$') {
        Write-Host "PostgreSQL DB      : PASS (connected to '$($Matches[1])')"
        Write-Host "Document Storage   : $(if (Test-Path $Matches[2]) { 'PASS' } else { 'WARNING (missing)' })"
    } elseif ($dbOut -match '^ERR\|([^|]+)\|(.*)$') {
        Write-Host "PostgreSQL DB      : FAIL ($($Matches[1]))"
        Write-Host "Document Storage   : $(if (Test-Path $Matches[2]) { 'PASS' } else { 'WARNING (missing)' })"
        $hasUnhealthy = $true
    } else {
        Write-Host "PostgreSQL DB      : UNABLE TO DETERMINE"
    }
}

function Show-ProcStatus {
    param([string]$Label, [string]$PidFile, [string[]]$Expected)
    if (-not (Test-Path $PidFile)) { Write-Host "$Label : NOT RUNNING"; return $false }
    if (Test-ManagedProcess -PidFile $PidFile -ExpectedProcessNames $Expected) {
        $p = Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1
        Write-Host "$Label : PASS (PID $p)"
        $script:runningCount++
        return $true
    }
    Write-Host "$Label : NOT RUNNING (cleaned stale PID)"
    return $false
}

$beUp = Show-ProcStatus -Label "Backend Process    " -PidFile (Join-Path $PidDir "backend.pid")  -Expected @("uvicorn", "python")
$wkUp = Show-ProcStatus -Label "Worker Process     " -PidFile (Join-Path $PidDir "worker.pid")   -Expected @("python")
$feUp = Show-ProcStatus -Label "Frontend Process   " -PidFile (Join-Path $PidDir "frontend.pid") -Expected @("node")

# Port & HTTP checks
try {
    $h = Invoke-WebRequest -Uri "http://127.0.0.1:$BackendPort/health" -UseBasicParsing -TimeoutSec 2
    Write-Host "Backend /health    : $(if ($h.StatusCode -eq 200) { 'PASS (200)' } else { 'FAIL'; $hasUnhealthy = $true })"
} catch {
    if (-not $beUp -and (Test-PortInUse -Port $BackendPort)) {
        Write-Host "Backend /health    : CONFLICT (port $BackendPort occupied by unmanaged process)"
        $hasUnhealthy = $true
    } else {
        Write-Host "Backend /health    : NOT RUNNING"
        if ($beUp) { $hasUnhealthy = $true }
    }
}

try {
    $hr = Invoke-WebRequest -Uri "http://127.0.0.1:$BackendPort/health/ready" -UseBasicParsing -TimeoutSec 2
    Write-Host "Backend /ready     : $(if ($hr.StatusCode -eq 200) { 'PASS (200)' } else { 'FAIL'; $hasUnhealthy = $true })"
} catch {
    Write-Host "Backend /ready     : $(if ($beUp) { 'FAIL'; $hasUnhealthy = $true } else { 'NOT RUNNING' })"
}

try {
    $fe = Invoke-WebRequest -Uri "http://127.0.0.1:$FrontendPort/login" -UseBasicParsing -TimeoutSec 2
    Write-Host "Frontend /login    : $(if ($fe.StatusCode -eq 200) { 'PASS (200)' } else { 'FAIL'; $hasUnhealthy = $true })"
} catch {
    if (-not $feUp -and (Test-PortInUse -Port $FrontendPort)) {
        Write-Host "Frontend /login    : CONFLICT (port $FrontendPort occupied by unmanaged process)"
        $hasUnhealthy = $true
    } else {
        Write-Host "Frontend /login    : NOT RUNNING"
        if ($feUp) { $hasUnhealthy = $true }
    }
}

Write-Host "Runtime Logs       : $(if (Test-Path $LogDir) { 'PASS' } else { 'NOT CREATED' })"
Write-Host "Backup Directory   : $(if (Test-Path $BackupDir) { 'PASS' } else { 'NOT CREATED' })"

if ($hasUnhealthy) { exit 1 }
if ($runningCount -eq 0) { exit 2 }
exit 0
