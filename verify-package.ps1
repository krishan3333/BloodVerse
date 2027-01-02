# Tries a packed ZIP the way a user would: unpacks it and runs both programs with nothing else on PATH.
# -Clean also insists that this PC has no Visual C++ runtime and no Blood, as in a fresh Windows.
# -NoDesktop is for containers, which cannot show windows: the window program must start and keep running.
param([Parameter(Mandatory)][string]$Zip, [switch]$Clean, [switch]$NoDesktop)
$ErrorActionPreference = 'Stop'
$Zip = (Resolve-Path $Zip).Path
$sums = Join-Path (Split-Path $Zip) 'SHA256SUMS.txt'
if ((Get-Content $sums -Raw) -notmatch (Get-FileHash $Zip).Hash) { throw 'The ZIP does not match SHA256SUMS.txt' }
Write-Host 'ok   checksum'

$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
if ($Clean) {
    foreach ($dll in 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll') {
        if (Test-Path "$env:SystemRoot\System32\$dll") { throw "This is no clean Windows: System32 holds $dll" }
    }
    if (Get-Command blood, clang, git -ErrorAction SilentlyContinue) { throw 'This is no clean Windows: it has development tools' }
    Write-Host 'ok   no Visual C++ runtime, Blood, Clang or Git on this system'
}

$work = Join-Path ([IO.Path]::GetTempPath()) "bloodverse-verify-$PID"
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory($Zip, $work)
try {
    $folder = (Get-ChildItem $work -Directory)[0].FullName
    $cli = Join-Path $folder 'bloodverse-cli.exe'
    $sample = Join-Path $work 'my project'
    New-Item -ItemType Directory "$sample/src" | Out-Null
    Set-Content "$sample/src/a.ts" "import { b } from './b'" -Encoding ascii
    Set-Content "$sample/src/b.ts" 'export const b = 1' -Encoding ascii

    $said = (& $cli --version) -join ''
    if ($LASTEXITCODE -ne 0 -or $said -notmatch '^bloodverse \d+\.\d+\.\d+$') { throw "The command line did not start: exit $LASTEXITCODE, '$said'" }
    Write-Host "ok   $said"
    $graph = (& $cli scan $sample) -join '' | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $graph.stats.files -ne 2 -or $graph.stats.edges -ne 1) { throw 'The scan of a small project went wrong' }
    $impact = (& $cli impact $sample 'src/b.ts') -join '' | ConvertFrom-Json
    if ($impact.direct -ne 1) { throw 'The impact of a file is wrong' }
    Write-Host 'ok   scan and impact'

    if ($NoDesktop) {
        $app = Start-Process (Join-Path $folder 'bloodverse.exe') -ArgumentList "`"$sample`"" -PassThru
        $null = $app.Handle
        if ($app.WaitForExit(8000)) { throw ('The window program ended with 0x{0:X8}' -f $app.ExitCode) }
        $loaded = ($app.Modules | Where-Object ModuleName -eq 'vcruntime140.dll').FileName
        Stop-Process -Id $app.Id
        if ($loaded -notlike "$folder*") { throw "The runtime came from '$loaded', not from the package" }
        Write-Host 'ok   the window program starts with the packed runtime and keeps running (no desktop here to show it on)'
    } else {
        $app = Start-Process (Join-Path $folder 'bloodverse.exe') -ArgumentList "`"$sample`"" -PassThru
        $null = $app.Handle
        $until = (Get-Date).AddSeconds(30)
        do { Start-Sleep -Milliseconds 250; $app.Refresh() } while (-not $app.HasExited -and $app.MainWindowTitle -notmatch 'my project' -and (Get-Date) -lt $until)
        if ($app.HasExited) { throw ('The window program ended with 0x{0:X8}' -f $app.ExitCode) }
        $title = $app.MainWindowTitle
        $loaded = ($app.Modules | Where-Object ModuleName -eq 'vcruntime140.dll').FileName
        if ($title -notmatch 'my project') { Stop-Process -Id $app.Id; throw "The window never showed the project. Its title is '$title'" }
        if ($loaded -notlike "$folder*") { Stop-Process -Id $app.Id; throw "The runtime came from $loaded, not from the package" }
        $null = $app.CloseMainWindow()
        if (-not $app.WaitForExit(10000)) { Stop-Process -Id $app.Id; throw 'The window did not close' }
        if ($app.ExitCode -ne 0) { throw "The window program ended with $($app.ExitCode)" }
        Write-Host "ok   window '$title' opened with the packed runtime, and closed"
    }
} finally {
    for ($i = 0; $i -lt 10 -and (Test-Path $work); $i++) { try { Remove-Item $work -Recurse -Force } catch { Start-Sleep -Milliseconds 300 } }
}
Write-Host 'The package works.'
