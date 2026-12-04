# 卸载 dsh-composer-drawer（不删除包目录，改名留备份）
# 用法: pwsh ./scripts/uninstall.ps1 -Profile desktop
param([string]$Profile = "desktop")
$ErrorActionPreference = "Stop"

$profileDir = Join-Path $env:USERPROFILE ".dsh/profiles/$Profile"
$target = Join-Path $profileDir "node_modules/dsh-composer-drawer"
$patch = Join-Path $profileDir "cordis.patch.yml"

if (Test-Path $patch) {
  $bakYml = "$patch.bak-" + (Get-Date -Format "yyyyMMdd-HHmmss")
  Copy-Item -Force $patch $bakYml
  $lines = Get-Content -LiteralPath $patch
  $out = New-Object System.Collections.Generic.List[string]
  $i = 0
  while ($i -lt $lines.Count) {
    $line = $lines[$i]
    if ($line -match "^\s*-\s*id:\s*composer-drawer\s*$") {
      if ($out.Count -gt 0 -and $out[$out.Count - 1] -match "^\s*-\s*insert:\s*$") { $out.RemoveAt($out.Count - 1) }
      $i++
      if ($i -lt $lines.Count -and $lines[$i] -match "^\s*name:\s*dsh-composer-drawer\s*$") { $i++ }
      continue
    }
    $out.Add($line)
    $i++
  }
  Set-Content -LiteralPath $patch -Value $out -Encoding UTF8
  Write-Host "patch entry removed (backup -> $bakYml)"
}

if (Test-Path $target) {
  $name = "dsh-composer-drawer.removed-" + (Get-Date -Format "yyyyMMdd-HHmmss")
  Rename-Item -LiteralPath $target -NewName $name
  Write-Host "package renamed to backup -> $name"
}
Write-Host "done. restart DSH to take effect."
