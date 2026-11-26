# Publishes a new TornaWind version to GitHub so installed copies can update.
#
#   npm run release -- -Version 1.0.1 -Notes "Fixed parapet C&C pressures"
#
# Steps: set the version in package.json -> build the NSIS installer ->
# commit + tag + push the source -> create a GitHub Release with the installer,
# its .blockmap and latest.yml (the file the app's updater reads).
param(
  [string]$Version,              # e.g. 1.0.1  (omit to release the version already in package.json)
  [string]$Notes = '',           # "What's new" text shown to users in the update dialog
  [Parameter(ValueFromRemainingArguments = $true)] [string[]]$Rest   # npm splits quoted notes into words
)
if ($Rest) { $Notes = (@($Notes) + $Rest | Where-Object { $_ }) -join ' ' }
$ErrorActionPreference = 'Stop'

# Runs a native command only for its exit code (PowerShell 5.1 would treat its stderr as an error).
function Test-Native { param([string]$Exe, [string[]]$ArgList)
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & $Exe @ArgList *> $null; return ($LASTEXITCODE -eq 0) } finally { $ErrorActionPreference = $old } }
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

# Use the portable tools in .tools\ when Git / GitHub CLI are not installed.
foreach ($p in "$root\.tools\git\cmd", "$root\.tools\gh\bin") { if (Test-Path $p) { $env:Path = "$p;$env:Path" } }
function Invoke-Checked { param([string]$Exe, [string[]]$ArgList)
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & $Exe @ArgList 2>&1 | ForEach-Object { "$_" } | Write-Host } finally { $ErrorActionPreference = $old }
  if ($LASTEXITCODE -ne 0) { throw "$Exe $($ArgList -join ' ') failed (exit $LASTEXITCODE)" } }

if (-not (Test-Native gh @('auth', 'status'))) { throw 'Not signed in to GitHub. Run:  .tools\gh\bin\gh.exe auth login' }

# 1. Version
$pkgPath = Join-Path $root 'package.json'
$pkgText = [IO.File]::ReadAllText($pkgPath)
if ($Version) {
  if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must look like 1.2.3 (got '$Version')" }
  $pkgText = [regex]::Replace($pkgText, '("version"\s*:\s*")[^"]+(")', "`${1}$Version`${2}", 1)
  [IO.File]::WriteAllText($pkgPath, $pkgText, (New-Object Text.UTF8Encoding $false))
}
$Version = ($pkgText | ConvertFrom-Json).version
$tag = "v$Version"

# Keep the version shown inside the app (footer, Authors tab, report) in step.
$htmlPath = Join-Path $root 'index.html'
$html = [IO.File]::ReadAllText($htmlPath)
$html2 = [regex]::Replace($html, "const APP_VER = '[^']*';", "const APP_VER = '$Version';", 1)
if ($html2 -ne $html) { [IO.File]::WriteAllText($htmlPath, $html2, (New-Object Text.UTF8Encoding $false)) }
if (Test-Native gh @('release', 'view', $tag)) { throw "Release $tag already exists on GitHub. Use a higher -Version." }
Write-Host "Releasing TornaWind $Version" -ForegroundColor Cyan

# 2. Build
if (Test-Path dist) { Remove-Item dist -Recurse -Force }
Invoke-Checked node @('node_modules/electron-builder/cli.js', '--win', 'nsis', '--x64', '--publish', 'never')
$exe = "dist\TornaWind-Setup-$Version.exe"
foreach ($f in $exe, "$exe.blockmap", 'dist\latest.yml') { if (-not (Test-Path $f)) { throw "Build output missing: $f" } }

# 3. Source: commit, tag, push
Invoke-Checked git @('add', '-A')
if (-not (Test-Native git @('diff', '--cached', '--quiet'))) { Invoke-Checked git @('commit', '-m', "TornaWind $Version") }
Invoke-Checked git @('tag', '-a', $tag, '-m', "TornaWind $Version")
Invoke-Checked git @('push', 'origin', 'HEAD')
Invoke-Checked git @('push', 'origin', $tag)

# 4. GitHub Release (published, so the updater can see it)
if (-not $Notes) { $Notes = "TornaWind $Version" }
Invoke-Checked gh @('release', 'create', $tag, $exe, "$exe.blockmap", 'dist\latest.yml',
  '--title', "TornaWind $Version", '--notes', $Notes, '--latest')

Write-Host "Done. Installed copies of TornaWind will offer $Version the next time they start." -ForegroundColor Green
