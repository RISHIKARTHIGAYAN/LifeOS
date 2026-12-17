<#
.SYNOPSIS
    Create a recoverable local backup of the LifeOS PostgreSQL database and private document storage.
    NOTE: For strictest DB-to-storage consistency, stop the background worker before backing up.
#>
[CmdletBinding()]
param(
    [string]$DatabaseName = "lifeos",
    [switch]$AllowTestDatabase,
    [string]$BackupRoot = "",
    [string]$StoragePathOverride = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "lib\lifeos-common.ps1")

$BackendDir = Join-Path $RepoRoot "backend"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
$BackupLog = Join-Path $RepoRoot "runtime\logs\backup.log"

if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
    throw "pg_dump not found in PATH. Install PostgreSQL client tools or add pg_dump to PATH."
}
if ($DatabaseName -eq "lifeos_test" -and -not $AllowTestDatabase) {
    throw "Refusing to back up 'lifeos_test' without -AllowTestDatabase."
}
if ($DatabaseName -ne "lifeos" -and -not $AllowTestDatabase) {
    throw "Refusing to back up unexpected database '$DatabaseName'."
}

if ([string]::IsNullOrWhiteSpace($BackupRoot)) {
    $BackupRoot = Join-Path $RepoRoot "backups"
}
if (-not (Test-Path $BackupRoot)) {
    New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
}

$Timestamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$BackupDir = Join-Path $BackupRoot $Timestamp
if (Test-Path $BackupDir) {
    throw "Backup directory already exists: $BackupDir"
}
$TempBackupDir = Join-Path $BackupRoot ".tmp_$Timestamp"
if (Test-Path $TempBackupDir) {
    throw "Temporary backup directory already exists: $TempBackupDir"
}

# Resolve storage path & pg connection parameters without printing secrets
$DbInfo = & $PythonExe -c "import os, sys; os.chdir(r'$BackendDir'); sys.path.insert(0, r'$BackendDir'); from urllib.parse import urlparse; from app.core.config import get_settings; s=get_settings(); u=urlparse(s.database_url); print(u.hostname or '127.0.0.1'); print(u.port or 5432); print(u.username or 'postgres'); print(s.local_storage_dir); print(u.path.lstrip('/'))"
if ($LASTEXITCODE -ne 0 -or $DbInfo.Count -lt 5) {
    throw "Unable to resolve backend configuration."
}
$PgHost = $DbInfo[0]
$PgPort = $DbInfo[1]
$PgUser = $DbInfo[2]
$ConfiguredStorageDir = $DbInfo[3]
$ConfiguredDb = $DbInfo[4]

if (-not $AllowTestDatabase -and $ConfiguredDb -ne "lifeos") {
    throw "Configured database is '$ConfiguredDb', expected 'lifeos'."
}

if (-not [string]::IsNullOrWhiteSpace($StoragePathOverride)) {
    $StoragePath = $StoragePathOverride
} elseif ([System.IO.Path]::IsPathRooted($ConfiguredStorageDir)) {
    $StoragePath = $ConfiguredStorageDir
} else {
    $StoragePath = [System.IO.Path]::GetFullPath((Join-Path $BackendDir $ConfiguredStorageDir))
}

if (-not (Test-Path $StoragePath)) {
    throw "Configured private storage directory does not exist: $StoragePath"
}

New-Item -ItemType Directory -Path $TempBackupDir -Force | Out-Null

$DumpFile = Join-Path $TempBackupDir "$DatabaseName.dump"
$StorageArchive = Join-Path $TempBackupDir "storage.zip"
$ManifestPath = Join-Path $TempBackupDir "manifest.json"
$IncompleteMarker = Join-Path $TempBackupDir "INCOMPLETE"

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

try {
    New-Item -ItemType File -Path $IncompleteMarker -Force | Out-Null
    Write-LifeOSLog -Level "INFO" -Message "Starting backup of '$DatabaseName' and storage '$StoragePath' to $TempBackupDir" -LogFile $BackupLog

    # 1. PostgreSQL custom-format dump
    & pg_dump --host $PgHost --port $PgPort --username $PgUser --format=custom --no-owner --no-acl --file $DumpFile $DatabaseName
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $DumpFile) -or (Get-Item $DumpFile).Length -eq 0) {
        throw "pg_dump failed or produced an empty dump file."
    }
    if (Get-Command pg_restore -ErrorAction SilentlyContinue) {
        & pg_restore --list $DumpFile | Out-Null
        if ($LASTEXITCODE -ne 0) {
            throw "pg_restore --list verification failed for dump file: $DumpFile"
        }
    }

    # 2. Private storage archive preserving directory structure (excluding secrets, logs, caches, temp files)
    $ExcludedNames = @(".env", ".env.local", "Thumbs.db", ".DS_Store", "__pycache__")
    $ExcludedExtensions = @(".log", ".tmp", ".temp", ".pyc", ".pyo")

    $StorageRootFull = (Get-Item $StoragePath).FullName.TrimEnd('\', '/')
    $AllFiles = @(Get-ChildItem -Path $StorageRootFull -Recurse -File -Force | Where-Object {
        $name = $_.Name
        $ext = $_.Extension.ToLowerInvariant()
        $rel = $_.FullName.Substring($StorageRootFull.Length).TrimStart('\', '/')
        $inExcludedDir = ($rel -split '[\\/]' | Where-Object { $ExcludedNames -contains $_ }).Count -gt 0
        (-not $inExcludedDir) -and ($ExcludedNames -notcontains $name) -and (-not $name.StartsWith(".env")) -and ($ExcludedExtensions -notcontains $ext)
    })

    $zip = [System.IO.Compression.ZipFile]::Open($StorageArchive, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $AllFiles) {
            $relPath = $file.FullName.Substring($StorageRootFull.Length).TrimStart('\', '/') -replace '\\', '/'
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file.FullName, $relPath, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    } finally {
        $zip.Dispose()
    }

    if (-not (Test-Path $StorageArchive)) {
        throw "Storage archive was not created: $StorageArchive"
    }
    $null = Test-SafeArchiveEntries -ZipPath $StorageArchive

    # 3. Compute checksums and byte sizes
    $DumpInfo = Get-Item $DumpFile
    $DumpHash = (Get-FileHash -Path $DumpFile -Algorithm SHA256).Hash
    $StorageInfo = Get-Item $StorageArchive
    $StorageHash = (Get-FileHash -Path $StorageArchive -Algorithm SHA256).Hash

    $SanitizedStorageSource = if ([string]::IsNullOrWhiteSpace($StoragePathOverride)) {
        $ConfiguredStorageDir
    } else {
        Split-Path -Leaf $StoragePath
    }

    $Manifest = [ordered]@{
        timestamp      = $Timestamp
        database_name  = $DatabaseName
        backup_type    = "complete"
        status         = "complete"
        dump_file      = $DumpInfo.Name
        dump_bytes     = $DumpInfo.Length
        dump_sha256    = $DumpHash
        storage_file   = $StorageInfo.Name
        storage_bytes  = $StorageInfo.Length
        storage_sha256 = $StorageHash
        storage_source = $SanitizedStorageSource
        storage_empty  = ($AllFiles.Count -eq 0)
    } | ConvertTo-Json -Depth 3

    $Manifest | Set-Content -Path $ManifestPath -Encoding UTF8
    Remove-Item $IncompleteMarker -Force -ErrorAction SilentlyContinue

    # 4. Publish verified backup set atomically
    Move-Item -Path $TempBackupDir -Destination $BackupDir
    Write-LifeOSLog -Level "INFO" -Message "Backup completed and verified: $BackupDir" -LogFile $BackupLog
    Write-Host "[OK] Complete backup created at: $BackupDir"
} catch {
    $errMsg = $_.Exception.Message
    Write-LifeOSLog -Level "ERROR" -Message "Backup failed: $errMsg" -LogFile $BackupLog
    if (Test-Path $TempBackupDir) {
        $FailedManifest = [ordered]@{
            timestamp     = $Timestamp
            database_name = $DatabaseName
            backup_type   = "complete"
            status        = "failed"
            error         = $errMsg
        } | ConvertTo-Json -Depth 3
        $FailedManifest | Set-Content -Path $ManifestPath -Encoding UTF8 -ErrorAction SilentlyContinue
        $FailedDir = Join-Path $BackupRoot "failed_$Timestamp"
        if (-not (Test-Path $FailedDir)) {
            Move-Item -Path $TempBackupDir -Destination $FailedDir -ErrorAction SilentlyContinue
        }
    }
    throw
}