<#
.SYNOPSIS
  Moves a Windows installation of "work" (installed without Docker) to Saman. Run it once, elevated.

.DESCRIPTION
    .\migrate.ps1 [-Version 0.6.0] [-DryRun]

  Renames the WORK_* settings to SAMAN_* (values stay as they are), copies uploads and backups and
  installs Saman. The database keeps its name and is used as it is. The old folder stays, so you can
  go back. Docker Compose installations use migrate.sh instead.
#>
[CmdletBinding()]
param([string]$Version, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13

$first = [version]'0.6.0' # the first release under the name Saman
$oldConf = Join-Path $env:ProgramData 'work'
$conf = Join-Path $env:ProgramData 'saman'
$oldEnv = Join-Path $oldConf 'work.env'

function Say($m) { Write-Host "==> $m" -ForegroundColor Cyan }

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrator')) {
  throw 'Run this in an elevated PowerShell (Run as administrator).'
}
if (-not (Test-Path $oldEnv)) { throw "$oldEnv not found: there is no installation of work here. Nothing was changed." }
if (Test-Path (Join-Path $conf 'saman.env')) { throw 'This installation was migrated already. Upgrade it with install.ps1.' }
if (-not $Version) {
  $Version = (Invoke-RestMethod 'https://api.github.com/repos/usesaman/backend/releases/latest').tag_name -replace '^v', ''
}
if ([version]($Version -replace '-.*$', '') -lt $first) { throw "$Version is not a Saman release yet. Nothing was changed." }

$raw = if ($env:SAMAN_RAW) { $env:SAMAN_RAW } else { "https://raw.githubusercontent.com/usesaman/backend/v$Version" }

Say "Moving this installation to Saman $Version"
if ($DryRun) { "Would: stop work, copy $oldConf to $conf with the new setting names and install Saman."; return }

$tmp = Join-Path ([IO.Path]::GetTempPath()) ('saman-migrate-' + [guid]::NewGuid())
New-Item -ItemType Directory $tmp | Out-Null
$stopped = $false
$done = $false
try {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  $name = "saman-$Version-windows-$arch.tar.gz"
  Say "Downloading $name"
  Invoke-WebRequest "$raw/deploy/native/install.ps1" -OutFile (Join-Path $tmp 'install.ps1') -UseBasicParsing
  Invoke-WebRequest "https://github.com/usesaman/backend/releases/download/v$Version/$name" -OutFile (Join-Path $tmp $name) -UseBasicParsing

  Say 'Stopping work'
  $stopped = $true
  foreach ($t in 'work-backend', 'work-frontend', 'work-caddy') {
    if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) {
      Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
      Disable-ScheduledTask -TaskName $t | Out-Null
    }
  }
  $prefix = Join-Path $env:ProgramFiles 'work'
  Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$prefix\*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }

  Say 'Copying settings, uploads and backups'
  New-Item -ItemType Directory (Join-Path $conf 'data') -Force | Out-Null
  foreach ($d in 'uploads', 'backups', 'caddy') {
    $from = Join-Path $oldConf "data\$d"
    if (Test-Path $from) { Copy-Item $from (Join-Path $conf 'data') -Recurse -Force }
  }
  $settings = [IO.File]::ReadAllText($oldEnv) -replace '(?m)^WORK_', 'SAMAN_'
  $settings = $settings.Replace("$oldConf\", "$conf\")
  [IO.File]::WriteAllText((Join-Path $conf 'saman.env'), $settings)

  $url = [regex]::Match($settings, '(?m)^SAMAN_FRONTEND_URL=(.*?)\r?$').Groups[1].Value
  $domain = $null
  $caddyfile = Join-Path $oldConf 'Caddyfile'
  if (Test-Path $caddyfile) { $domain = ((Get-Content $caddyfile -TotalCount 1) -replace '\s*\{.*$', '').Trim() }

  Say "Installing Saman $Version"
  $install = @{ Url = $url; Bundle = (Join-Path $tmp $name) }
  if ($domain) { $install.Domain = $domain }
  & (Join-Path $tmp 'install.ps1') @install
  $done = $true
  Say "Done. $oldConf is still there, and work's tasks are only disabled. Delete them once you are sure."
} finally {
  if ($stopped -and -not $done) {
    Write-Warning 'The migration did not finish. Bringing work back...'
    Remove-Item (Join-Path $conf 'saman.env') -Force -ErrorAction SilentlyContinue
    foreach ($t in 'saman-backend', 'saman-frontend', 'saman-caddy') {
      Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
      Disable-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue | Out-Null
    }
    foreach ($t in 'work-backend', 'work-frontend', 'work-caddy') {
      if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) {
        Enable-ScheduledTask -TaskName $t | Out-Null
        Start-ScheduledTask -TaskName $t
      }
    }
  }
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
