<#
.SYNOPSIS
    Start the local LifeOS production-like MVP stack (PostgreSQL check, FastAPI, unified worker, Next.js).
#>
[CmdletBinding()]
param(
    [int]$BackendPort = 0,
    [int]$FrontendPort = 3100,
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "lib\lifeos-common.ps1")

$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$RuntimeDir = Join-Path $RepoRoot "runtime"
$PidDir = Join-Path $RuntimeDir "pids"
$LogDir = Join-Path $RuntimeDir "logs"
$StateDir = Join-Path $RuntimeDir "state"
$StartupLog = Join-Path $LogDir "operations.log"

foreach ($dir in @($RuntimeDir, $PidDir, $LogDir, $StateDir)) {
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
}

# Verify repository structure & required files without printing secrets
$BackendEnv = Join-Path $BackendDir ".env"
$FrontendEnv = Join-Path $FrontendDir ".env.local"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
$UvicornExe = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"
$NodeModules = Join-Path $FrontendDir "node_modules"

if (-not (Test-Path $BackendEnv)) { throw "Missing backend/.env configuration file." }
if (-not (Test-Path $FrontendEnv)) { throw "Missing frontend/.env.local configuration file." }
if (-not (Test-Path $PythonExe)) { throw "Missing backend/.venv/Scripts/python.exe." }
if (-not (Test-Path $UvicornExe)) { throw "Missing backend/.venv/Scripts/uvicorn.exe." }
if (-not (Test-Path $NodeModules)) { throw "Missing frontend/node_modules. Run npm install in frontend/." }

$BackendPort = Resolve-LifeOSBackendPort -FrontendDir $FrontendDir -OverridePort $BackendPort

# Verify database identity is strictly 'lifeos' and verify connectivity
$DbName = & $PythonExe -c "import os, sys; os.chdir(r'$BackendDir'); sys.path.insert(0, r'$BackendDir'); from urllib.parse import urlparse; from app.core.config import get_settings; print(urlparse(get_settings().database_url).path.lstrip('/'))"
if ($LASTEXITCODE -ne 0 -or $DbName -ne "lifeos") {
    throw "Refusing to start: configured database must be 'lifeos' (got '$DbName')."
}
$DbCheck = & $PythonExe -c "import asyncio, os, sqlalchemy as sa, sys; os.chdir(r'$BackendDir'); sys.path.insert(0, r'$BackendDir'); from sqlalchemy.ext.asyncio import create_async_engine; from app.core.config import get_settings
async def main():
    e = create_async_engine(get_settings().database_url)
    async with e.connect() as c:
        r = await c.execute(sa.text('SELECT current_database()'))
        print(r.scalar())
    await e.dispose()
asyncio.run(main())"
if ($LASTEXITCODE -ne 0 -or $DbCheck -ne "lifeos") {
    throw "Refusing to start: PostgreSQL connectivity or database identity check failed."
}
Write-LifeOSLog -Level "INFO" -Message "Verified PostgreSQL connectivity to database '$DbName'." -LogFile $StartupLog

$BackendPidFile = Join-Path $PidDir "backend.pid"
$WorkerPidFile = Join-Path $PidDir "worker.pid"
$FrontendPidFile = Join-Path $PidDir "frontend.pid"

$startedThisRun = @()
try {
    # 1. Start FastAPI Backend
    if (Test-ManagedProcess -PidFile $BackendPidFile -ExpectedProcessNames @("uvicorn", "python")) {
        Write-LifeOSLog -Level "INFO" -Message "Backend already running (PID $(Get-Content $BackendPidFile))." -LogFile $StartupLog
    } else {
        if (Test-PortInUse -Port $BackendPort) {
            throw "Port $BackendPort is already occupied by an unmanaged process. Stop that process or pass -BackendPort."
        }
        $beOut = Join-Path $LogDir "backend.log"
        $beErr = Join-Path $LogDir "backend.err.log"
        Invoke-LogRotation -LogFile $beOut; Invoke-LogRotation -LogFile $beErr
        $beProc = Start-Process -FilePath $UvicornExe -ArgumentList "app.main:app --host 127.0.0.1 --port $BackendPort" -WorkingDirectory $BackendDir -RedirectStandardOutput $beOut -RedirectStandardError $beErr -PassThru -WindowStyle Hidden
        $beProc.Id | Set-Content -Path $BackendPidFile
        $startedThisRun += @{ Name = "Backend"; Pid = $beProc.Id; PidFile = $BackendPidFile }

        $ready = $false
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Seconds 1
            try {
                $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$BackendPort/health/ready" -UseBasicParsing -TimeoutSec 2
                if ($resp.StatusCode -eq 200) { $ready = $true; break }
            } catch {}
        }
        if (-not $ready) { throw "Backend failed readiness check at http://127.0.0.1:$BackendPort/health/ready" }
        Write-LifeOSLog -Level "INFO" -Message "Backend ready at http://127.0.0.1:$BackendPort (PID $($beProc.Id))." -LogFile $StartupLog
    }

    # 2. Start Unified Background Worker
    if (Test-ManagedProcess -PidFile $WorkerPidFile -ExpectedProcessNames @("python")) {
        Write-LifeOSLog -Level "INFO" -Message "Worker already running (PID $(Get-Content $WorkerPidFile))." -LogFile $StartupLog
    } else {
        $wkOut = Join-Path $LogDir "worker.log"
        $wkErr = Join-Path $LogDir "worker.err.log"
        Invoke-LogRotation -LogFile $wkOut; Invoke-LogRotation -LogFile $wkErr
        $wkProc = Start-Process -FilePath $PythonExe -ArgumentList "-m app.workers.runner" -WorkingDirectory $BackendDir -RedirectStandardOutput $wkOut -RedirectStandardError $wkErr -PassThru -WindowStyle Hidden
        $wkProc.Id | Set-Content -Path $WorkerPidFile
        $startedThisRun += @{ Name = "Worker"; Pid = $wkProc.Id; PidFile = $WorkerPidFile }
        Write-LifeOSLog -Level "INFO" -Message "Worker started (PID $($wkProc.Id))." -LogFile $StartupLog
    }

    # 3. Build & Start Next.js Production Frontend
    if (Test-ManagedProcess -PidFile $FrontendPidFile -ExpectedProcessNames @("node")) {
        Write-LifeOSLog -Level "INFO" -Message "Frontend already running (PID $(Get-Content $FrontendPidFile))." -LogFile $StartupLog
    } else {
        if (Test-PortInUse -Port $FrontendPort) {
            throw "Port $FrontendPort is already occupied by an unmanaged process. Stop that process or pass -FrontendPort."
        }
        $NextBuildId = Join-Path $FrontendDir ".next\BUILD_ID"
        $needsBuild = -not (Test-Path $NextBuildId)
        if (-not $needsBuild -and -not $SkipBuild) {
            $buildTime = (Get-Item $NextBuildId).LastWriteTimeUtc
            $newerSrc = Get-ChildItem -Path (Join-Path $FrontendDir "src") -Recurse -File | Where-Object { $_.LastWriteTimeUtc -gt $buildTime } | Select-Object -First 1
            if ($newerSrc) { $needsBuild = $true }
        }
        if (-not $SkipBuild -and $needsBuild) {
            Write-LifeOSLog -Level "INFO" -Message "Building Next.js production bundle..." -LogFile $StartupLog
            Push-Location $FrontendDir
            try {
                & npm run build
                if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
            } finally { Pop-Location }
        }
        $feOut = Join-Path $LogDir "frontend.log"
        $feErr = Join-Path $LogDir "frontend.err.log"
        Invoke-LogRotation -LogFile $feOut; Invoke-LogRotation -LogFile $feErr
        $NextBin = Join-Path $FrontendDir "node_modules\next\dist\bin\next"
        $feProc = Start-Process -FilePath "node" -ArgumentList "`"$NextBin`" start -p $FrontendPort -H 127.0.0.1" -WorkingDirectory $FrontendDir -RedirectStandardOutput $feOut -RedirectStandardError $feErr -PassThru -WindowStyle Hidden
        $feProc.Id | Set-Content -Path $FrontendPidFile
        $startedThisRun += @{ Name = "Frontend"; Pid = $feProc.Id; PidFile = $FrontendPidFile }

        $feReady = $false
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Seconds 1
            try {
                $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$FrontendPort/login" -UseBasicParsing -TimeoutSec 2
                if ($resp.StatusCode -eq 200) { $feReady = $true; break }
            } catch {}
        }
        if (-not $feReady) { throw "Frontend failed to respond at http://127.0.0.1:$FrontendPort" }
        Write-LifeOSLog -Level "INFO" -Message "Frontend ready at http://127.0.0.1:$FrontendPort (PID $($feProc.Id))." -LogFile $StartupLog
    }
} catch {
    Write-LifeOSLog -Level "ERROR" -Message "Startup failed: $($_.Exception.Message)" -LogFile $StartupLog
    foreach ($item in $startedThisRun) {
        Stop-Process -Id $item.Pid -Force -ErrorAction SilentlyContinue
        Remove-Item $item.PidFile -Force -ErrorAction SilentlyContinue
        Write-LifeOSLog -Level "WARN" -Message "Cleaned up $($item.Name) (PID $($item.Pid)) started during failed run." -LogFile $StartupLog
    }
    throw
}

Write-Host "`nLifeOS is running:"
Write-Host "  Frontend: http://127.0.0.1:$FrontendPort"
Write-Host "  Backend:  http://127.0.0.1:$BackendPort"
Write-Host "  Logs:     $LogDir"
