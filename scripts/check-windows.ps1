# Use only on disposable hosted runners. The NSIS installer changes user registration.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$IsWindows) {
  throw 'Requires a disposable Windows runner'
}
$setup = @(Get-ChildItem release -Filter '*.exe' -File)
if ($setup.Count -ne 1) { throw 'Expected a single NSIS package' }
$target = Join-Path $env:RUNNER_TEMP ('Mulehang 检查 ' + [guid]::NewGuid())
$exe = Join-Path $target 'Mulehang Pi.exe'
$remove = Join-Path $target 'Uninstall Mulehang Pi.exe'

function Invoke-Installer([string]$Path, [string]$Arguments) {
  $child = Start-Process -FilePath $Path -ArgumentList $Arguments -PassThru -Wait
  if ($child.ExitCode -ne 0) { throw "Installer exited with $($child.ExitCode)" }
}

try {
  foreach ($pass in 1, 2) {
    Invoke-Installer $setup[0].FullName "/S /D=$target"
    if (!(Test-Path -LiteralPath $exe)) { throw 'Missing executable' }
    node scripts/desktop-smoke.cjs $exe
    if ($LASTEXITCODE -ne 0) { throw "Desktop smoke failed in pass $pass" }
    $children = Get-Process -Name 'Mulehang Pi' -ErrorAction SilentlyContinue | Where-Object Path -eq $exe
    if ($children) { throw 'Application processes still running' }
  }
} finally {
  if (Test-Path -LiteralPath $remove) { Invoke-Installer $remove '/S' }
}
if (Test-Path -LiteralPath $exe) { throw 'Uninstall left the executable in place' }
