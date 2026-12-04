# 安装 dsh-composer-drawer 到本机 DSH profile
# 用法: pwsh ./scripts/install.ps1 -Profile desktop
param([string]$Profile = "desktop")
$ErrorActionPreference = "Stop"

$pkgDir = Split-Path -Parent $PSScriptRoot
$profileDir = Join-Path $env:USERPROFILE ".dsh/profiles/$Profile"
$modules = Join-Path $profileDir "node_modules"
$target = Join-Path $modules "dsh-composer-drawer"
$patch = Join-Path $profileDir "cordis.patch.yml"

if (-not (Test-Path $patch)) { throw "profile config not found: $patch" }
New-Item -ItemType Directory -Force -Path $modules | Out-Null

if (Test-Path $target) {
  $bak = "$target.bak-" + (Get-Date -Format "yyyyMMdd-HHmmss")
  Copy-Item -Recurse -Force $target $bak
  Write-Host "backed up old package -> $bak"
} else {
  New-Item -ItemType Directory -Force -Path $target | Out-Null
}

foreach ($item in @("package.json", "cordis.patch.yml", "README.md", "LICENSE", "lib", "scripts", "test")) {
  $src = Join-Path $pkgDir $item
  if (Test-Path $src) { Copy-Item -Recurse -Force $src (Join-Path $target $item) }
}
Write-Host "installed -> $target"

$yml = Get-Content -Raw -LiteralPath $patch
if ($yml -notmatch "dsh-composer-drawer") {
  $bakYml = "$patch.bak-" + (Get-Date -Format "yyyyMMdd-HHmmss")
  Copy-Item -Force $patch $bakYml
  Write-Host "backed up config -> $bakYml"
  $entry = "`n- insert:`n    - id: composer-drawer`n      name: dsh-composer-drawer`n"
  Add-Content -LiteralPath $patch -Value $entry -NoNewline
  Write-Host "patch entry appended"
} else {
  Write-Host "patch entry already present, skipped"
}

Write-Host "done. restart DSH to take effect."
