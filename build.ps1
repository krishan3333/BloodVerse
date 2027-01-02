# Builds BloodVerse into bin/. Add -All for the benchmark as well.
param([switch]$All)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$want = '0.0.26'
$have = (& blood --version) -join ' '
if ($have -notmatch [regex]::Escape($want)) { throw "BloodVerse needs Blood $want. This is: $have" }
New-Item -ItemType Directory -Force bin, .bloodverse/stores | Out-Null
$programs = @{ 'bloodverse' = 'app.main'; 'bloodverse-cli' = 'app.cli.main' }
if ($All) { $programs['bloodverse-bench'] = 'app.bench.main' }
# Blood's own default needs a processor with AVX2. This one runs on every 64-bit PC, and measured the same speed.
if (-not $env:BLOOD_CPU) { $env:BLOOD_CPU = 'x86-64' }
foreach ($name in $programs.Keys) {
    & blood build $programs[$name] -o "bin/$name.exe" --db .bloodverse/stores/programs
    if ($LASTEXITCODE -ne 0) { throw "$name did not build" }
}
# Marks the window program as one without a console. Blood's link flag for this would also change the command line.
$path = Join-Path $PSScriptRoot 'bin/bloodverse.exe'
$bytes = [IO.File]::ReadAllBytes($path)
$header = [BitConverter]::ToInt32($bytes, 0x3C)
if ([Text.Encoding]::ASCII.GetString($bytes, $header, 2) -ne 'PE') { throw 'bloodverse.exe is not a Windows program' }
$bytes[$header + 92] = 2
[IO.File]::WriteAllBytes($path, $bytes)
Write-Host "Built: bin\bloodverse.exe [FOLDER]"
