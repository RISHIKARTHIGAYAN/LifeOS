<#
.SYNOPSIS
    Safe isolated automated tests for LifeOS PowerShell operational helpers and scripts.
#>
$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $RepoRoot "scripts\lib\lifeos-common.ps1")

$TempRoot = Join-Path $env:TEMP ("lifeos-ops-test-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $TempRoot -Force | Out-Null

try {
    # 1. Parser check for all scripts
    $scripts = @(
        "scripts\lib\lifeos-common.ps1",
        "scripts\start-lifeos.ps1",
        "scripts\stop-lifeos.ps1",
        "scripts\status-lifeos.ps1",
        "scripts\backup-lifeos.ps1",
        "scripts\restore-lifeos.ps1",
        "scripts\rotate-secrets.ps1"
    )
    foreach ($rel in $scripts) {
        $full = Join-Path $RepoRoot $rel
        $errors = $null
        $null = [System.Management.Automation.Language.Parser]::ParseFile($full, [ref]$null, [ref]$errors)
        if ($errors.Count -gt 0) { throw "Syntax error in $rel" }
    }
    Write-Host "[PASS] PowerShell parser checks (6 scripts)"

    # 2. Backend port resolution from mock frontend/.env.local
    $mockFe = Join-Path $TempRoot "frontend"
    New-Item -ItemType Directory -Path $mockFe -Force | Out-Null
    "NEXT_PUBLIC_API_URL=http://127.0.0.1:8001" | Set-Content (Join-Path $mockFe ".env.local")
    $resolvedPort = Resolve-LifeOSBackendPort -FrontendDir $mockFe
    if ($resolvedPort -ne 8001) { throw "Expected port 8001, got $resolvedPort" }
    Write-Host "[PASS] Backend port resolution (8001)"

    # 3. Stale PID cleanup & process-name mismatch protection
    $pidFile = Join-Path $TempRoot "stale.pid"
    "999999" | Set-Content $pidFile
    if (Test-ManagedProcess -PidFile $pidFile -ExpectedProcessNames @("python")) {
        throw "Expected false for non-existent PID"
    }
    if (Test-Path $pidFile) { throw "Expected stale PID file to be removed" }

    # Current PowerShell PID should fail ExpectedProcessNames @('node') and remove PID file without killing self
    "$PID" | Set-Content $pidFile
    if (Test-ManagedProcess -PidFile $pidFile -ExpectedProcessNames @("node")) {
        throw "Expected false for mismatched ProcessName"
    }
    if (Test-Path $pidFile) { throw "Expected mismatched PID file to be cleaned" }
    Write-Host "[PASS] Stale PID cleanup and process-name mismatch protection"

    # 4. Protected database target refusal
    foreach ($protected in @("lifeos", "lifeos_test", "")) {
        $threw = $false
        try { $null = Test-ProtectedDatabaseTarget -DatabaseName $protected } catch { $threw = $true }
        if (-not $threw) { throw "Expected refusal for protected database '$protected'" }
    }
    $null = Test-ProtectedDatabaseTarget -DatabaseName "lifeos_restore_20261214_200000"
    Write-Host "[PASS] Protected database target refusal (lifeos, lifeos_test)"

    # 5. Safe archive entry validation & path traversal rejection
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $goodZip = Join-Path $TempRoot "good.zip"
    $badZip = Join-Path $TempRoot "bad.zip"

    $z1 = [System.IO.Compression.ZipFile]::Open($goodZip, [System.IO.Compression.ZipArchiveMode]::Create)
    $e1 = $z1.CreateEntry("docs/sample.txt")
    $w1 = New-Object System.IO.StreamWriter($e1.Open()); $w1.Write("ok"); $w1.Dispose()
    $z1.Dispose()
    $null = Test-SafeArchiveEntries -ZipPath $goodZip

    $z2 = [System.IO.Compression.ZipFile]::Open($badZip, [System.IO.Compression.ZipArchiveMode]::Create)
    $e2 = $z2.CreateEntry("../../evil.txt")
    $w2 = New-Object System.IO.StreamWriter($e2.Open()); $w2.Write("bad"); $w2.Dispose()
    $z2.Dispose()

    $rejected = $false
    try { $null = Test-SafeArchiveEntries -ZipPath $badZip } catch { $rejected = $true }
    if (-not $rejected) { throw "Expected unsafe archive path traversal to be rejected" }
    Write-Host "[PASS] Safe archive validation & path traversal rejection"

    # 6. Log rotation check
    $logFile = Join-Path $TempRoot "test.log"
    "x" * 200 | Set-Content $logFile
    Invoke-LogRotation -LogFile $logFile -MaxBytes 100 -KeepCount 2
    if (-not (Test-Path "$logFile.1")) { throw "Expected rotated log file $logFile.1" }
    Write-Host "[PASS] Log rotation"

    Write-Host "`nAll operational script tests passed."
} finally {
    Remove-Item -Recurse -Force $TempRoot -ErrorAction SilentlyContinue
}
