# Checks the code and runs every test. The parts run at the same time, each with its own store.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force .bloodverse/stores | Out-Null
$parts = @(
    @{ name = 'check and lint'; args = 'lint --db .bloodverse/stores/checks' },
    @{ name = 'core tests'; args = 'test bloodverse --db .bloodverse/stores/t-engine' },
    @{ name = 'app tests'; args = 'test app --db .bloodverse/stores/t-app' }
)
foreach ($p in $parts) {
    $p.log = ".bloodverse/$($p.name -replace ' ', '-').log"
    $p.run = Start-Process blood -ArgumentList $p.args -NoNewWindow -PassThru -RedirectStandardOutput $p.log -RedirectStandardError "$($p.log).err"
    $null = $p.run.Handle
}
$failed = $false
foreach ($p in $parts) {
    $p.run.WaitForExit()
    $good = $p.run.ExitCode -eq 0
    Write-Host "$(if ($good) { 'ok  ' } else { 'FAIL' }) $($p.name): $(Get-Content $p.log -Tail 1)"
    if (-not $good) { $failed = $true; Get-Content $p.log, "$($p.log).err" | Write-Host }
}
if ($failed) { exit 1 }
