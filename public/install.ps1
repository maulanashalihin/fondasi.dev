# fondasi installer for Windows — downloads the prebuilt `fondasi` CLI and runs setup.
#
# Run in PowerShell:
#   powershell -ExecutionPolicy Bypass -c "irm https://fondasi.dev/install.ps1 | iex"
#
# Environment:
#   $env:FONDASI_VERSION  CLI version to install, e.g. 0.1.0 (default: latest cli-v*)
#   $env:FONDASI_SETUP    extra args for `fondasi setup` (default: --all), e.g. "--rust"
#   $env:FONDASI_REPO     repository (default maulanashalihin/fondasi.dev)
$ErrorActionPreference = 'Stop'

$Repo = if ($env:FONDASI_REPO) { $env:FONDASI_REPO } else { 'maulanashalihin/fondasi.dev' }
$Version = if ($env:FONDASI_VERSION) { $env:FONDASI_VERSION } else { 'latest' }
$SetupArgs = if ($env:FONDASI_SETUP) { $env:FONDASI_SETUP } else { '--all' }

function Say($m) { Write-Host "fondasi-install: $m" }

$Arch = (Get-CimInstance Win32_Processor).Architecture
# 9 = x64, 12 = ARM64
if ($Arch -eq 9) { $Target = 'x86_64-pc-windows-msvc' }
elseif ($Arch -eq 12) {
  Write-Host 'fondasi-install: no prebuilt binary for Windows ARM64 yet — use WSL2 instead:' 
  Write-Host 'fondasi-install:   wsl --install -d Ubuntu'
  Write-Host 'fondasi-install:   wsl -e sh -c "curl -fsSL https://fondasi.dev/install.sh | sh"'
  exit 1
}
else { Write-Host "fondasi-install: error: unsupported architecture ($Arch)"; exit 1 }

if ($Version -eq 'latest') {
  Say 'resolving latest cli-v* release'
  $Releases = Invoke-RestMethod "https://api.github.com/repos/$Repo/releases?per_page=30" -Headers @{ 'User-Agent' = 'fondasi-ps1' }
  $Tag = ($Releases | Where-Object { $_.tag_name -like 'cli-v*' } | Select-Object -First 1).tag_name
  if (-not $Tag) { Write-Host 'fondasi-install: error: could not resolve latest release (set $env:FONDASI_VERSION)'; exit 1 }
}
elseif ($Version -like 'cli-v*') { $Tag = $Version }
elseif ($Version -like 'v*') { $Tag = "cli-$Version" }
else { $Tag = "cli-v$Version" }

$Asset = "fondasi-$Target.zip"
$Base = "https://github.com/$Repo/releases/download/$Tag"

$Stage = Join-Path $env:TEMP ("fondasi-install-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $Stage | Out-Null
try {
  Say "installing fondasi $Tag for $Target"
  Invoke-WebRequest "$Base/SHA256SUMS.txt" -OutFile (Join-Path $Stage 'SHA256SUMS.txt')
  Invoke-WebRequest "$Base/$Asset" -OutFile (Join-Path $Stage $Asset)

  $Expected = (Get-Content (Join-Path $Stage 'SHA256SUMS.txt') | Where-Object { $_ -match [regex]::Escape($Asset) } | ForEach-Object { ($_ -split '\s+')[0] }).ToLower()
  if (-not $Expected) { throw "SHA256SUMS.txt does not list $Asset" }
  $Actual = (Get-FileHash (Join-Path $Stage $Asset) -Algorithm SHA256).Hash.ToLower()
  if ($Expected -ne $Actual) { throw "SHA-256 MISMATCH for $Asset — nothing installed" }
  Say 'SHA-256 verified'

  Expand-Archive -Path (Join-Path $Stage $Asset) -DestinationPath $Stage -Force
  $Exe = Join-Path $Stage 'fondasi.exe'
  if (-not (Test-Path $Exe)) { throw "$Asset has no fondasi.exe" }

  $BinDir = Join-Path $HOME '.fondasi\bin'
  New-Item -ItemType Directory -Path $BinDir -Force | Out-Null
  Copy-Item $Exe (Join-Path $BinDir 'fondasi.exe') -Force

  if (-not (& (Join-Path $BinDir 'fondasi.exe') --version)) { throw 'installed binary does not run' }
  Say "$(& (Join-Path $BinDir 'fondasi.exe') --version) installed"

  $UserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  if ($UserPath -notlike "*$BinDir*") {
    [Environment]::SetEnvironmentVariable('Path', "$UserPath;$BinDir", 'User')
    $env:Path = "$env:Path;$BinDir"
    Say "added $BinDir to your user PATH (open a new terminal to use it everywhere)"
  }

  Say "running: fondasi setup $SetupArgs"
  & (Join-Path $BinDir 'fondasi.exe') setup ($SetupArgs -split '\s+' | Where-Object { $_ -ne '' })
}
finally {
  Remove-Item -Recurse -Force $Stage -ErrorAction SilentlyContinue
}
