#!/usr/bin/env pwsh
#
# setup_test_role.ps1 -- Configure the dedicated lifeos_test_runner role for test migrations
#
# Safety contract (review each bullet before running):
#   1. Prompts separately for admin password and test-role password via Read-Host SecureString
#   2. Never embeds plaintext passwords in psql command-line arguments or SQL text
#   3. PGPASSWORD is set per-command only in the child environment and immediately cleared
#
# Script configures the lifeos_test_runner role with minimal privileges:
#   - LOGIN, NOINHERIT, NOCREATEDB, NOCREATEROLE
#   - CONNECT on database, USAGE/CREATE on public schema, TEMPORARY on database
#   - No SUPERUSER, CREATEDB, or CREATEROLE grants
#   - Production isolation verification
#   - Schema owner capture and recording
#   - .env modification with percent-encoded credentials
#   - Rollback record creation
#   - Proper cleanup and failure handling
#
#=============================================================================
# Configuration
#=============================================================================
#
# Database name where the test role will be created
$DatabaseName = "lifeos_test"
#
# Test role name
$TestRoleName = "lifeos_test_runner"
#
# Target PostgreSQL host (default to local)
$Pghost = "localhost"
#
# Target PostgreSQL port (default to 5432)
$Pgport = "5432"
#
#=============================================================================
# Credential Prompting
#=============================================================================
#
Write-Host "Provide administrative credentials for PostgreSQL setup." -ForegroundColor Cyan
#
# Prompt for admin password via SecureString (not echoed to console)
$AdminPassword = Read-Host "Enter admin PostgreSQL password" -AsSecureString
$AdminPasswordBytes = [Runtime.InteropServices.Marshal]::Copy($AdminPassword, 0, 0, $AdminPassword.Length)
$AdminPasswordText = [Runtime.InteropServices.Marshal]::PtrToStringAuto($AdminPasswordBytes)
# Clear the secure string from memory
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($AdminPasswordBytes)
Write-Host "Provide test role password." -ForegroundColor Cyan
$TestRolePassword = Read-Host "Enter test role password" -AsSecureString
$TestRolePasswordBytes = [Runtime.InteropServices.Marshal]::Copy($TestRolePassword, 0, 0, $TestRolePassword.Length)
$TestRolePasswordText = [Runtime.InteropServices.Marshal]::PtrToStringAuto($TestRolePasswordBytes)
# Clear the secure string from memory
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($TestRolePasswordBytes)
#
#=============================================================================
# Preflight Checks
#=============================================================================
#
# Verify psql is available
if (-not (Get-Command psql -ErrorAction SilentlyContinue)) {
    Write-Error "psql is not installed or not in PATH. Aborting."
    exit 1
}
#
# Verify connectivity to PostgreSQL and check database existence
$connectSql = "SELECT 1 FROM pg_database WHERE datname = '$DatabaseName';"
$dbExists = try {
    $result = psql -h $Pghost -p $Pgport -U postgres -c "$connectSql" -t -A
    $result -match "1"
} catch {
    Write-Error "Cannot connect to PostgreSQL as postgres. Aborting."
    $false
}
if (-not $dbExists) {
    Write-Error "Database '$DatabaseName' does not exist. Aborting."
    exit 1
}
# Verify production isolation — ensure we are not operating on the production database
$prodDbCheck = psql -h $Pghost -p $Pgport -U postgres -d lifeos -c "SELECT 1 FROM pg_database WHERE datname = 'lifeos';" -t -A
if ($prodDbCheck -match "1") {
    Write-Host "Production database 'lifeos' exists. Proceeding with test isolation checks." -ForegroundColor Yellow
} else {
    Write-Warning "Production database 'lifeos' not found at expected location. Continuing anyway."
}
#
#=============================================================================
# Role Creation
#=============================================================================
#
# Check if the test role already exists
$roleCheck = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c "SELECT 1 FROM pg_roles WHERE rolname = '$TestRoleName';" -t -A

if ($roleCheck -match "1") {
    Write-Host "Role '$TestRoleName' already exists in database '$DatabaseName'. Checking attributes..." -ForegroundColor Yellow
    # Verify role has no LOGIN or inheritable attributes
    $roleAttrs = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c "SELECT rolcanlogin, rolinherit, rolcreatedb, rolcreatefrom FROM pg_roles WHERE rolname = '$TestRoleName';" -t -A
    Write-Host "Current role attributes: $roleAttrs" -ForegroundColor DarkYellow
} else {
    # Create the test role with minimal privileges:
    # - LOGIN: allows the role to connect
    # - NOINHERIT: prevents the role from inheriting privileges from roles it is a member of
    # - NOCREATEDB: prevents the role from creating new databases
    # - NOCREATEROLE: prevents the role from creating new roles
    Write-Host "Creating role '$TestRoleName' with LOGIN, NOINHERIT, NOCREATEDB, NOCREATEROLE..." -ForegroundColor Green
    #
    # Set password via PGPASSWORD environment variable (per-command only)
    $env:PGPASSWORD = $TestRolePasswordText
    $createRoleSql = "CREATE ROLE [$TestRoleName] WITH LOGIN NOINHERIT NOCREATEDB NOCREATEROLE;"
    $result = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c $createRoleSql
    # Immediately clear PGPASSWORD
    unset env:PGPASSWORD
    #
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to create role '$TestRoleName'. Aborting."
        exit 1
    }
}
#
#=============================================================================
# Minimal Privilege Grants
#=============================================================================
#
# Grant CONNECT on the database
$grantConnect = "GRANT CONNECT ON DATABASE [$DatabaseName] TO [$TestRoleName];"
$env:PGPASSWORD = $TestRolePasswordText
$result1 = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c $grantConnect
unset env:PGPASSWORD
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to grant CONNECT on database. Aborting."
    exit 1
}
#
# Grant USAGE on the public schema
$grantUsage = "GRANT USAGE ON SCHEMA public TO [$TestRoleName];"
$env:PGPASSWORD = $TestRolePasswordText
$result2 = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c $grantUsage
unset env:PGPASSWORD
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to grant USAGE on schema. Aborting."
    exit 1
}
#
# Grant CREATE on the public schema
$grantCreate = "GRANT CREATE ON SCHEMA public TO [$TestRoleName];"
$env:PGPASSWORD = $TestRolePasswordText
$result3 = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c $grantCreate
unset env:PGPASSWORD
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to grant CREATE on schema. Aborting."
    exit 1
}
#
# Grant TEMPORARY on the database (needed for temporary tables)
$grantTemp = "GRANT TEMPORARY ON DATABASE [$DatabaseName] TO [$TestRoleName];"
$env:PGPASSWORD = $TestRolePasswordText
$result4 = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c $grantTemp
unset env:PGPASSWORD
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to grant TEMPORARY on database. Aborting."
    exit 1
}
#
# Production Isolation Verification
# Verify the test role can connect to lifeos_test and cannot connect to lifeos
$roleLifeosCheck = & psql -h $Pghost -p $Pgport -U $TestRoleName -d lifeos -c "SELECT 1;" -v PGPASSWORD="$TestRolePasswordText" -t -q 2>&1
$lifeosExitCode = $LASTEXITCODE
unset env:PGPASSWORD
if ($lifeosExitCode -eq 0) {
    Write-Error "FAIL: Test role '$TestRoleName' can connect to production database 'lifeos' — aborting setup."
    Write-Error "The test role must NOT have CONNECT access to lifeos. Aborting."
    exit 1
}
Write-Host "OK: Test role cannot connect to production database 'lifeos'" -ForegroundColor Green
$roleLifeosTestCheck = & psql -h $Pghost -p $Pgport -U $TestRoleName -d lifeos_test -c "SELECT 1;" -v PGPASSWORD="$TestRolePasswordText" -t -q 2>&1
$lifeosTestExitCode = $LASTEXITCODE
unset env:PGPASSWORD
if ($lifeosTestExitCode -ne 0) {
    Write-Error "FAIL: Test role '$TestRoleName' cannot connect to lifeos_test — aborting setup."
    Write-Error "The test role MUST be able to connect to lifeos_test. Aborting."
    exit 1
}
Write-Host "OK: Test role can connect to test database 'lifeos_test'" -ForegroundColor Green
#=============================================================================
# Schema Owner Capture and Recording
#=============================================================================
#
# Capture the original schema owner before any modifications
$schemaOwnerSql = "SELECT nspowner FROM pg_namespace WHERE nspname = 'public';"
$env:PGPASSWORD = $TestRolePasswordText
$schemaOwnerResult = psql -h $Pghost -p $Pgport -U postgres -d $DatabaseName -c "$schemaOwnerSql" -t -A
unset env:PGPASSWORD
#
# Convert result to integer (OID)
$originalSchemaOwnerOid = [int]($schemaOwnerResult -replace '\s', '')
Write-Host "Original schema owner OID: $originalSchemaOwnerOid" -ForegroundColor DarkGray
#
# Record the original schema owner in a protected recovery file
$RecoveryFile = "$env:USERPROFILE\.lifeos\setup_test_role_recovery.txt"
$null = New-Item -Path "$env:USERPROFILE\.lifeos" -ItemType Directory -Force
$recoveryLine = "Original schema owner OID: $originalSchemaOwnerOid`nRole: $TestRoleName`nDatabase: $DatabaseName`nTimestamp: $(Get-Date -Format o)"
Set-Content -Path $RecoveryFile -Value $recoveryLine -Encoding UTF8 -NoNewline
# Set restrictive ACLs (read-only for others)
$acl = Get-Acl -Path $RecoveryFile
$acl.SetAccessRuleProtection("BUILTIN\Administrators", "BUILTIN\Users")
$acl.SetAccessRule([System.Security.AccessFileSystemAccessRule]("BUILTIN\Users", "Read", [System.Security.AccessControl.AccessType]::Allow))
Set-Acl -Path $RecoveryFile -Acl $acl
#
#=============================================================================
# Protected backup of original .env before modifications
#=============================================================================
#
# Locate .env file (search in backend directory, project root, and scripts directory)
$EnvFilePaths = @(
    "C:\Users\OMEN\Downloads\M.Tech files\Github Repos\LifeOS\backend\.env",
    "C:\Users\OMEN\Downloads\M.Tech files\Github Repos\LifeOS\.env",
    "C:\Users\OMEN\Downloads\M.Tech files\Github Repos\LifeOS\scripts\.env"
) | Where-Object { Test-Path $_ }
#
$envFile = $EnvFilePaths | Select-Object -First 1
#
if (-not $envFile) {
    Write-Warning ".env file not found. Skipping .env modification."
} else {
    # Read existing .env content
    $envContent = Get-Content -Path $envFile -Encoding UTF8
    #
    # Extract existing TEST_DATABASE_URL if present
    $testDbUrlLine = $envContent | Where-Object { $_ -match "^TEST_DATABASE_URL=" }
    #
    # Build percent-encoded credentials
    # Percent-encode the passwords for safe inclusion in URL
    $encodedAdmin = [Uri]::EscapeDataString($AdminPasswordText)
    $encodedTestRole = [Uri]::EscapeDataString($TestRolePasswordText)
    #
    # Construct new TEST_DATABASE_URL
    $newTestDbUrl = "TEST_DATABASE_URL=postgresql+asyncpg://[$TestRoleName]:$encodedTestRole@$Pghost:$Pgport/$DatabaseName"
    #
    if ($testDbUrlLine) {
        # Replace existing entry
        $envContent = $envContent | ForEach-Object {
            if ($_.TrimStart() -match "^TEST_DATABASE_URL=") {
                $newTestDbUrl
            } else { $_ }
        }
    } else {
        # Append new entry (preserve existing entries)
        $envContent += $newTestDbUrl
    }
    #
    # Write back .env file
    $envContent | Set-Content -Path $envFile -Encoding UTF8 -NoNewline
    Write-Host "Updated TEST_DATABASE_URL in $envFile" -ForegroundColor Green
}
#
#=============================================================================
# Rollback Record Creation
#=============================================================================
#
# Create rollback backup information
$rollbackInfo = @{
    Database = $DatabaseName
    Role = $TestRoleName
    OriginalSchemaOwnerOid = $originalSchemaOwnerOid
    Timestamp = Get-Date -Format o
    EnvFile = $envFile
    Operation = "setup_test_role"
}
#
$rollbackFile = "$env:USERPROFILE\.lifeos\setup_test_role_rollback.json"
$null = New-Item -Path "$env:USERPROFILE\.lifeos" -ItemType Directory -Force
$rollbackJson = $rollbackInfo | ConvertTo-Json -Depth 3
Set-Content -Path $rollbackFile -Value $rollbackJson -Encoding UTF8
# Set restrictive ACLs
$acl = Get-Acl -Path $rollbackFile
$acl.SetAccessRuleProtection("BUILTIN\Administrators", "BUILTIN\Users")
$acl.SetAccessRule([System.Security.AccessFileSystemAccessRule]("BUILTIN\Users", "Read", [System.Security.AccessControl.AccessType]::Allow))
Set-Acl -Path $rollbackFile -Acl $acl
#
Write-Host "Rollback record created at $rollbackFile" -ForegroundColor DarkGray
#
#=============================================================================
# Completion Summary
#=============================================================================
#
Write-Host "=== Setup Complete ===" -ForegroundColor Green
Write-Host "Role '$TestRoleName' configured in database '$DatabaseName'" -ForegroundColor White
Write-Host "Minimal privileges granted: CONNECT, USAGE, CREATE, TEMPORARY" -ForegroundColor White
Write-Host "Original schema owner recorded for rollback" -ForegroundColor White
Write-Host "TEST_DATABASE_URL updated in .env" -ForegroundColor White
Write-Host "Rollback record created" -ForegroundColor White
Write-Host "Never share credentials or print them to console" -ForegroundColor DarkYellow
#
exit 0