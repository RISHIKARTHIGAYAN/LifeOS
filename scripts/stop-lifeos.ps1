<#
.SYNOPSIS
    Gracefully stop managed LifeOS processes (frontend, worker, backend) without stopping PostgreSQL.
#>
[CmdletBinding()]
param(
    [int]$GraceSeconds = 10
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "lib\lifeos-common.ps1")

$PidDir = Join-Path $RepoRoot "runtime\pids"
$LogFile = Join-Path $RepoRoot "runtime\logs\operations.log"

$stopped = @()
$alreadyStopped = @()

function Stop-ManagedService {
    param([string]$Name, [string]$PidFile, [string[]]$ExpectedProcessNames)
    if (-not (Test-Path $PidFile)) {
        $script:alreadyStopped += $Name
        Write-LifeOSLog -Level "INFO" -Message "$Name is already stopped (no PID file)." -LogFile $LogFile
        return
    }
    $rawPid = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($rawPid -notmatch '^\d+$') {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        $script:alreadyStopped += $Name
        Write-LifeOSLog -Level "WARN" -Message "Removed invalid PID file for $Name." -LogFile $LogFile
        return
    }
    $targetPid = [int]$rawPid
    $proc = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
    if (-not $proc) {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        $script:alreadyStopped += $Name
        Write-LifeOSLog -Level "INFO" -Message "Cleaned stale PID file for $Name (PID $targetPid)." -LogFile $LogFile
        return
    }
    if ($ExpectedProcessNames -and ($ExpectedProcessNames -notcontains $proc.ProcessName)) {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        $script:alreadyStopped += $Name
        Write-LifeOSLog -Level "WARN" -Message "Stale PID $targetPid belongs to '$($proc.ProcessName)', not $Name; removed PID file without stopping." -LogFile $LogFile
        return
    }

    Write-LifeOSLog -Level "INFO" -Message "Stopping $Name (PID $targetPid)..." -LogFile $LogFile
    try {
        $null = $proc.CloseMainWindow()
        if (-not $proc.WaitForExit($GraceSeconds * 1000)) {
            Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue
            Write-LifeOSLog -Level "WARN" -Message "Force-stopped $Name (PID $targetPid) after ${GraceSeconds}s grace timeout." -LogFile $LogFile
        } else {
            Write-LifeOSLog -Level "INFO" -Message "Gracefully stopped $Name (PID $targetPid)." -LogFile $LogFile
        }
    } catch {
        Stop-Process -Id $targetPid -Force -ErrorAction SilentlyContinue
        Write-LifeOSLog -Level "WARN" -Message "Force-stopped $Name (PID $targetPid)." -LogFile $LogFile
    }
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    $script:stopped += $Name
}

Stop-ManagedService -Name "Frontend" -PidFile (Join-Path $PidDir "frontend.pid") -ExpectedProcessNames @("node")
Stop-ManagedService -Name "Worker"   -PidFile (Join-Path $PidDir "worker.pid")   -ExpectedProcessNames @("python")
Stop-ManagedService -Name "Backend"  -PidFile (Join-Path $PidDir "backend.pid")  -ExpectedProcessNames @("uvicorn", "python")

Write-Host "`nSummary: Stopped=[$($stopped -join ', ')] AlreadyStopped=[$($alreadyStopped -join ', ')] (PostgreSQL left running)"
