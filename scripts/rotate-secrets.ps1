<#
.SYNOPSIS
    Safely rotate local LifeOS credentials (JWT_SECRET_KEY, LOCAL_SIGNED_URL_SECRET, and PostgreSQL lifeos role password)
    without printing secrets or exposing them in command-line arguments or logs.
#>
[CmdletBinding()]
param(
    [switch]$SkipPostgres,
    [string]$PgAdminUser = "postgres",
    [string]$PgHost = "127.0.0.1",
    [int]$PgPort = 5432
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "lib\lifeos-common.ps1")

$BackendDir = Join-Path $RepoRoot "backend"
$EnvPath = Join-Path $BackendDir ".env"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
$BackupDir = Join-Path $RepoRoot "runtime\env_backups"
$LogFile = Join-Path $RepoRoot "runtime\logs\operations.log"

if (-not (Test-Path $EnvPath)) { throw "Missing backend/.env" }
if (-not (Test-Path $PythonExe)) { throw "Missing backend/.venv/Scripts/python.exe" }

Write-Host "=== LifeOS Safe Credential Rotation ==="
Write-Host "Planned actions:"
Write-Host "  1. Create restricted backup of backend/.env under runtime/env_backups/."
Write-Host "  2. Generate fresh 48-byte cryptographic JWT_SECRET_KEY and LOCAL_SIGNED_URL_SECRET."
if (-not $SkipPostgres) {
    Write-Host "  3. Prompt interactively (masked) for a new PostgreSQL password for role 'lifeos',"
    Write-Host "     update PostgreSQL via psql, and update DATABASE_URL / TEST_DATABASE_URL."
}
Write-Host "  4. Preserve GROQ_API_KEY and all unrelated settings."
Write-Host "Impact: Existing JWT sessions, refresh tokens, and signed document URLs will be invalidated."

$Confirm = Read-Host "Type ROTATE to proceed"
if ($Confirm -ne "ROTATE") {
    Write-Host "Rotation cancelled. No changes were made."
    exit 0
}

if (-not (Test-Path $BackupDir)) {
    New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
}
$EnvBackup = Join-Path $BackupDir ("env.backup." + (Get-Date -Format "yyyyMMdd_HHmmss"))
Copy-Item -Path $EnvPath -Destination $EnvBackup -Force
Write-LifeOSLog -Level "INFO" -Message "Created restricted env backup (path withheld from logs)." -LogFile $LogFile

$NewPgPassPlain = $null
if (-not $SkipPostgres) {
    if (-not (Get-Command psql -ErrorAction SilentlyContinue)) {
        throw "psql not found in PATH. Install PostgreSQL client tools or pass -SkipPostgres."
    }
    $secPass1 = Read-Host "Enter new PostgreSQL password for role 'lifeos'" -AsSecureString
    $secPass2 = Read-Host "Confirm new PostgreSQL password" -AsSecureString
    $bstr1 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPass1)
    $bstr2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secPass2)
    try {
        $p1 = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr1)
        $p2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr2)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr1)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr2)
    }
    if ($p1 -ne $p2 -or [string]::IsNullOrWhiteSpace($p1)) {
        throw "Passwords did not match or were empty. Aborting without changes."
    }
    $NewPgPassPlain = $p1
}

# Execute atomic update in Python via stdin/env so secrets never appear in CLI arguments or stdout
$env:LIFEOS_ROTATE_PG_PASS = if ($NewPgPassPlain) { $NewPgPassPlain } else { "" }
$env:LIFEOS_ROTATE_SKIP_PG = if ($SkipPostgres) { "1" } else { "0" }
$env:LIFEOS_PG_ADMIN = $PgAdminUser
$env:LIFEOS_PG_HOST = $PgHost
$env:LIFEOS_PG_PORT = "$PgPort"

$env:LIFEOS_ENV_PATH = $EnvPath

try {
    $pyScript = @'
import os, secrets, subprocess, tempfile
from pathlib import Path
from urllib.parse import quote, urlparse, urlunparse

env_path = Path(os.environ['LIFEOS_ENV_PATH'])
raw = env_path.read_text(encoding='utf-8')
newline = '\r\n' if '\r\n' in raw else '\n'
lines = raw.splitlines()

new_jwt = secrets.token_urlsafe(48)
new_signed = secrets.token_urlsafe(48)
skip_pg = os.environ.get('LIFEOS_ROTATE_SKIP_PG') == '1'
pg_pass = os.environ.get('LIFEOS_ROTATE_PG_PASS', '')

if not skip_pg:
    escaped = pg_pass.replace("'", "''")
    sql = f"ALTER ROLE lifeos WITH PASSWORD '{escaped}';"
    proc = subprocess.run(
        ['psql', '-U', os.environ['LIFEOS_PG_ADMIN'], '-h', os.environ['LIFEOS_PG_HOST'], '-p', os.environ['LIFEOS_PG_PORT'], '-d', 'lifeos', '-v', 'ON_ERROR_STOP=1'],
        input=sql,
        text=True,
        capture_output=True,
    )
    if proc.returncode != 0:
        raise SystemExit('PostgreSQL role password update failed.')

def update_db_url(val: str, new_pw: str) -> str:
    u = urlparse(val)
    user = u.username or 'lifeos'
    host = u.hostname or '127.0.0.1'
    port = f':{u.port}' if u.port else ''
    netloc = f'{quote(user, safe="")}:{quote(new_pw, safe="")}@{host}{port}'
    return urlunparse((u.scheme, netloc, u.path, u.params, u.query, u.fragment))

seen = set()
out = []
for line in lines:
    if line.startswith('JWT_SECRET_KEY='):
        out.append(f'JWT_SECRET_KEY={new_jwt}')
        seen.add('JWT_SECRET_KEY')
    elif line.startswith('LOCAL_SIGNED_URL_SECRET='):
        out.append(f'LOCAL_SIGNED_URL_SECRET={new_signed}')
        seen.add('LOCAL_SIGNED_URL_SECRET')
    elif not skip_pg and line.startswith('DATABASE_URL='):
        out.append('DATABASE_URL=' + update_db_url(line.split('=', 1)[1], pg_pass))
        seen.add('DATABASE_URL')
    elif not skip_pg and line.startswith('TEST_DATABASE_URL='):
        out.append('TEST_DATABASE_URL=' + update_db_url(line.split('=', 1)[1], pg_pass))
        seen.add('TEST_DATABASE_URL')
    else:
        out.append(line)

if 'JWT_SECRET_KEY' not in seen:
    out.append(f'JWT_SECRET_KEY={new_jwt}')
if 'LOCAL_SIGNED_URL_SECRET' not in seen:
    out.append(f'LOCAL_SIGNED_URL_SECRET={new_signed}')

fd, tmp = tempfile.mkstemp(dir=str(env_path.parent), prefix='.env.tmp.')
try:
    with os.fdopen(fd, 'w', encoding='utf-8', newline='') as f:
        f.write(newline.join(out) + newline)
    os.replace(tmp, env_path)
except Exception:
    if os.path.exists(tmp):
        os.unlink(tmp)
    raise
print('ROTATION_COMPLETE: True')
'@
    $pyScript | & $PythonExe -
    if ($LASTEXITCODE -ne 0) { throw "Credential rotation failed. Original backend/.env backup is at $EnvBackup" }
} finally {
    Remove-Item Env:LIFEOS_ENV_PATH -ErrorAction SilentlyContinue
    Remove-Item Env:LIFEOS_ROTATE_PG_PASS -ErrorAction SilentlyContinue
    Remove-Item Env:LIFEOS_ROTATE_SKIP_PG -ErrorAction SilentlyContinue
    Remove-Item Env:LIFEOS_PG_ADMIN -ErrorAction SilentlyContinue
    Remove-Item Env:LIFEOS_PG_HOST -ErrorAction SilentlyContinue
    Remove-Item Env:LIFEOS_PG_PORT -ErrorAction SilentlyContinue
}

Write-LifeOSLog -Level "INFO" -Message "Credential rotation completed without printing secret values." -LogFile $LogFile
Write-Host "[OK] Rotation complete. Restart LifeOS (stop-lifeos.ps1 -> start-lifeos.ps1) to apply new secrets."
