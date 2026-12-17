<#
.SYNOPSIS
    Safely restore a LifeOS backup into a newly created recovery database and separate storage directory
    using a PostgreSQL administrative account without altering the least-privilege lifeos role.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupDir,
    [Parameter(Mandatory = $true)]
    [string]$TargetDatabase,
    [Parameter(Mandatory = $true)]
    [string]$TargetStorageDir,
    [string]$PgAdminUser = "postgres",
    [switch]$AutoConfirm
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "lib\lifeos-common.ps1")

$BackendDir = Join-Path $RepoRoot "backend"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $BackupDir)) {
    throw "Backup directory does not exist: $BackupDir"
}
if (Test-Path (Join-Path $BackupDir "INCOMPLETE")) {
    throw "Backup directory is marked INCOMPLETE and cannot be restored."
}

$ManifestPath = Join-Path $BackupDir "manifest.json"
if (-not (Test-Path $ManifestPath)) { throw "Missing manifest.json in $BackupDir" }

$Manifest = Get-Content $ManifestPath -Raw | ConvertFrom-Json
if ($Manifest.status -ne "complete") {
    throw "Backup manifest status is '$($Manifest.status)', expected 'complete'."
}

# Detect legacy database-only backup vs complete backup
$IsLegacyDbOnly = ($null -eq $Manifest.storage_file -or [string]::IsNullOrWhiteSpace($Manifest.storage_file)) -and ($Manifest.storage_bytes -eq 0) -and ($Manifest.backup_type -ne "complete")
if ($Manifest.backup_type -eq "complete" -and [string]::IsNullOrWhiteSpace($Manifest.storage_file)) {
    throw "Backup manifest claims 'complete' backup_type but storage_file is missing."
}

# Verify database dump existence, byte size, and SHA-256
$DumpFile = Join-Path $BackupDir $Manifest.dump_file
if (-not (Test-Path $DumpFile)) { throw "Missing dump file: $DumpFile" }
$ActualDumpBytes = (Get-Item $DumpFile).Length
if ($ActualDumpBytes -ne $Manifest.dump_bytes) {
    throw "Dump size mismatch: expected $($Manifest.dump_bytes) bytes, got $ActualDumpBytes bytes."
}
$ActualDumpHash = (Get-FileHash -Path $DumpFile -Algorithm SHA256).Hash
if ($ActualDumpHash -ne $Manifest.dump_sha256) {
    throw "Dump integrity check failed (SHA-256 mismatch)."
}

# Verify storage archive existence, byte size, SHA-256, and zip entry safety
$StorageArchive = $null
if (-not $IsLegacyDbOnly) {
    $StorageArchive = Join-Path $BackupDir $Manifest.storage_file
    if (-not (Test-Path $StorageArchive)) { throw "Missing storage archive: $StorageArchive" }
    $ActualStorageBytes = (Get-Item $StorageArchive).Length
    if ($ActualStorageBytes -ne $Manifest.storage_bytes) {
        throw "Storage archive size mismatch: expected $($Manifest.storage_bytes) bytes, got $ActualStorageBytes bytes."
    }
    $ActualStorageHash = (Get-FileHash -Path $StorageArchive -Algorithm SHA256).Hash
    if ($ActualStorageHash -ne $Manifest.storage_sha256) {
        throw "Storage archive integrity check failed (SHA-256 mismatch)."
    }
    $null = Test-SafeArchiveEntries -ZipPath $StorageArchive
}

# Validate target database and storage destination
$null = Test-ProtectedDatabaseTarget -DatabaseName $TargetDatabase
if (Test-Path $TargetStorageDir) {
    $existingItems = Get-ChildItem -Path $TargetStorageDir -Force
    if ($existingItems.Count -gt 0) {
        throw "Refusing to restore into non-empty storage directory: $TargetStorageDir"
    }
}

Write-Host "=== LifeOS Safe Administrative Restore ==="
Write-Host "Backup Timestamp : $($Manifest.timestamp)"
Write-Host "Backup Path      : $BackupDir"
Write-Host "Source Database  : $($Manifest.database_name)"
Write-Host "Target Database  : $TargetDatabase"
Write-Host "Target Storage   : $TargetStorageDir"
Write-Host "Admin Role       : $PgAdminUser"

if ($IsLegacyDbOnly) {
    Write-Warning "LEGACY DATABASE-ONLY BACKUP DETECTED: This backup contains no private storage archive and CANNOT provide complete document recovery."
} else {
    Write-Host "Backup Type      : Complete (Database + Private Storage)"
}

if (-not $AutoConfirm) {
    $Confirm = Read-Host "Type RESTORE to proceed"
    if ($Confirm -ne "RESTORE") {
        Write-Host "Restore cancelled."
        exit 0
    }
}

if (-not (Get-Command createdb -ErrorAction SilentlyContinue) -or -not (Get-Command pg_restore -ErrorAction SilentlyContinue) -or -not (Get-Command psql -ErrorAction SilentlyContinue)) {
    throw "createdb/pg_restore/psql not found in PATH."
}

$DbInfo = & $PythonExe -c "import os, sys; os.chdir(r'$BackendDir'); sys.path.insert(0, r'$BackendDir'); from urllib.parse import urlparse; from app.core.config import get_settings; u=urlparse(get_settings().database_url); print(u.hostname or '127.0.0.1'); print(u.port or 5432)"
$PgHost = $DbInfo[0]
$PgPort = $DbInfo[1]

$useExistingPgPass = (-not [string]::IsNullOrWhiteSpace($env:PGPASSWORD)) -or (-not [string]::IsNullOrWhiteSpace($env:PGPASSFILE))
$bstr = [IntPtr]::Zero
$tempPgPass = $null
$prevPgPassFile = $env:PGPASSFILE

try {
    if (-not $useExistingPgPass) {
        $secAdminPass = Read-Host "Enter PostgreSQL password for admin role '$PgAdminUser'" -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secAdminPass)
        $tempPgPass = [IO.Path]::GetTempFileName()
        $plainPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
        $escPass = $plainPass.Replace('\', '\\').Replace(':', '\:')
        "${PgHost}:${PgPort}:*:${PgAdminUser}:${escPass}" | Set-Content -Path $tempPgPass -Encoding ASCII
        $env:PGPASSFILE = $tempPgPass
    }

    & createdb --host $PgHost --port $PgPort --username $PgAdminUser $TargetDatabase
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to create recovery database '$TargetDatabase'. Source backup and production databases are untouched."
    }

    & pg_restore --host $PgHost --port $PgPort --username $PgAdminUser --no-owner --no-acl --dbname $TargetDatabase $DumpFile
    if ($LASTEXITCODE -ne 0) {
        throw "pg_restore failed. To clean up, drop '$TargetDatabase'. Original database '$($Manifest.database_name)' and source backup are untouched."
    }

    & psql --host $PgHost --port $PgPort --username $PgAdminUser --dbname $TargetDatabase -c "SELECT current_database(), count(*) AS user_count FROM users;"
    if ($LASTEXITCODE -ne 0) {
        throw "Post-restore verification query failed on '$TargetDatabase'."
    }
} finally {
    if ($bstr -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    $plainPass = $null
    if ($prevPgPassFile) { $env:PGPASSFILE = $prevPgPassFile } else { Remove-Item Env:PGPASSFILE -ErrorAction SilentlyContinue }
    if ($tempPgPass -and (Test-Path $tempPgPass)) { Remove-Item $tempPgPass -Force -ErrorAction SilentlyContinue }
}

if ($StorageArchive) {
    if (-not (Test-Path $TargetStorageDir)) {
        New-Item -ItemType Directory -Path $TargetStorageDir -Force | Out-Null
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($StorageArchive, $TargetStorageDir)
}

if ($IsLegacyDbOnly) {
    Write-Warning "Database-only restore completed into '$TargetDatabase'. No storage files were restored (legacy backup)."
} else {
    Write-Host "[OK] Complete restore verified into '$TargetDatabase' and '$TargetStorageDir'."
}
Write-Host "Original 'lifeos' and 'lifeos_test' databases and source backup are untouched."