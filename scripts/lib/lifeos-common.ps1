<#
.SYNOPSIS
    Shared operational helpers for LifeOS local Windows scripts.
#>

function Write-LifeOSLog {
    param(
        [ValidateSet("INFO", "WARN", "ERROR")]
        [string]$Level = "INFO",
        [string]$Message,
        [string]$LogFile = ""
    )
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$ts] [$Level] $Message"
    Write-Host $line
    if (-not [string]::IsNullOrWhiteSpace($LogFile)) {
        $dir = Split-Path -Parent $LogFile
        if ($dir -and -not (Test-Path $dir)) {
            New-Item -ItemType Directory -Path $dir -Force | Out-Null
        }
        Invoke-LogRotation -LogFile $LogFile
        Add-Content -Path $LogFile -Value $line -Encoding UTF8
    }
}

function Invoke-LogRotation {
    param(
        [string]$LogFile,
        [long]$MaxBytes = 5242880,
        [int]$KeepCount = 3
    )
    if (-not (Test-Path $LogFile)) { return }
    $info = Get-Item $LogFile -ErrorAction SilentlyContinue
    if (-not $info -or $info.Length -lt $MaxBytes) { return }
    for ($i = $KeepCount; $i -ge 1; $i--) {
        $src = if ($i -eq 1) { $LogFile } else { "$LogFile.$($i - 1)" }
        $dst = "$LogFile.$i"
        if (Test-Path $src) {
            Move-Item -Path $src -Destination $dst -Force -ErrorAction SilentlyContinue
        }
    }
}

function Resolve-LifeOSBackendPort {
    param(
        [string]$FrontendDir,
        [int]$OverridePort = 0
    )
    if ($OverridePort -gt 0) { return $OverridePort }
    $port = 8001
    $feEnv = Join-Path $FrontendDir ".env.local"
    if (Test-Path $feEnv) {
        $apiLine = Select-String -Path $feEnv -Pattern "^NEXT_PUBLIC_API_URL=" | Select-Object -First 1
        if ($apiLine) {
            try {
                $parsedPort = ([uri]($apiLine.Line.Split("=", 2)[1].Trim())).Port
                if ($parsedPort -gt 0) { $port = $parsedPort }
            } catch {}
        }
    }
    return $port
}

function Test-PortInUse {
    param([int]$Port, [string]$HostAddress = "127.0.0.1")
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect($HostAddress, $Port, $null, $null)
        $connected = $iar.AsyncWaitHandle.WaitOne(300, $false)
        if ($connected -and $client.Connected) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Test-ManagedProcess {
    param(
        [string]$PidFile,
        [string[]]$ExpectedProcessNames = @()
    )
    if (-not (Test-Path $PidFile)) { return $false }
    $rawPid = (Get-Content $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($rawPid -notmatch '^\d+$') {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        return $false
    }
    $proc = Get-Process -Id ([int]$rawPid) -ErrorAction SilentlyContinue
    if (-not $proc) {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        return $false
    }
    if ($ExpectedProcessNames.Count -gt 0 -and ($ExpectedProcessNames -notcontains $proc.ProcessName)) {
        Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
        return $false
    }
    return $true
}

function Test-SafeArchiveEntries {
    param([string]$ZipPath)
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
        foreach ($entry in $zip.Entries) {
            $name = $entry.FullName -replace '\\', '/'
            if ($name.StartsWith("/") -or $name -match '^[A-Za-z]:' -or $name -match '(^|/)\.\.(/|$)') {
                throw "Unsafe archive entry detected: $($entry.FullName)"
            }
        }
    } finally {
        $zip.Dispose()
    }
    return $true
}

function Test-ProtectedDatabaseTarget {
    param([string]$DatabaseName)
    if ([string]::IsNullOrWhiteSpace($DatabaseName)) {
        throw "Target database name cannot be empty."
    }
    if ($DatabaseName -in @("lifeos", "lifeos_test")) {
        throw "Refusing to overwrite protected database '$DatabaseName'."
    }
    return $true
}
