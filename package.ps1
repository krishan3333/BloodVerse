# Packs bin/ into dist/BloodVerse-VERSION-windows-x64.zip, which runs on a PC without any development tools.
# Run build.ps1 first. Nothing is uploaded.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Read-Version($file, $pattern) {
    if ((Get-Content $file -Raw) -notmatch $pattern) { throw "No version in $file" }
    $Matches[1]
}
$version = Read-Version 'app/package.blood' 'version: "([\d.]+)"'
$others = (Read-Version 'engine/package.blood' 'version: "([\d.]+)"'), (Read-Version 'engine/src/protocol.blood' 'ENGINE_VERSION: str = "([\d.]+)"')
foreach ($o in $others) { if ($o -ne $version) { throw "The versions in app/, engine/ and protocol.blood differ: $version and $o" } }
$built = (& bin/bloodverse-cli.exe --version) -join ''
if ($built -ne "bloodverse $version") { throw "bin/ holds '$built', not $version. Run build.ps1" }

$name = "BloodVerse-$version-windows-x64"
$stage = Join-Path $PSScriptRoot "dist/$name"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force "$stage/licenses" | Out-Null
Copy-Item bin/bloodverse.exe, bin/bloodverse-cli.exe $stage
Copy-Item LICENSE "$stage/LICENSE.txt"

# The only file that Windows itself may lack is the Visual C++ runtime. Microsoft allows shipping it beside a program.
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$studio = & $vswhere -latest -products * -property installationPath
$runtime = Get-ChildItem "$studio/VC/Redist/MSVC/*/x64/Microsoft.VC*.CRT/vcruntime140.dll" |
    Sort-Object { [version]$_.VersionInfo.FileVersionRaw } | Select-Object -Last 1
if (-not $runtime) { throw 'vcruntime140.dll was not found. Install the MSVC C++ Build Tools' }
if ((Get-AuthenticodeSignature $runtime.FullName).Status -ne 'Valid') { throw "$($runtime.FullName) is not signed by Microsoft" }
Copy-Item $runtime.FullName $stage

$blood = Split-Path (Split-Path (Get-Command blood).Source)
Copy-Item "$blood/LICENSE" "$stage/licenses/Blood-LICENSE.txt"
Copy-Item "$blood/THIRD-PARTY-NOTICES.md" "$stage/licenses/Blood-THIRD-PARTY-NOTICES.txt"
Copy-Item "$blood/UNICODE-LICENSE.txt" "$stage/licenses/Unicode-LICENSE.txt"

@"
BloodVerse $version for 64-bit Windows 11. Windows 10 has not been tested.

Start bloodverse.exe and choose a folder, or drop a folder on bloodverse.exe.
Nothing has to be installed. Keep vcruntime140.dll beside the programs.

Windows may say "Windows protected your PC", because the programs are not signed.
Compare the SHA-256 of the ZIP with SHA256SUMS.txt on the release page, then choose
"More info" and "Run anyway".

Command line:
  bloodverse-cli.exe scan FOLDER           the graph as JSON
  bloodverse-cli.exe impact FOLDER FILE    what depends on FILE
  bloodverse-cli.exe cycles FOLDER         files that import each other in a circle

Nothing in the folder is run or changed, and nothing leaves your computer.
Git is optional. It adds the status of each file.

To remove BloodVerse, delete this folder.
Guide, source and problems: https://github.com/krishan3333/BloodVerse

vcruntime140.dll $($runtime.VersionInfo.FileVersionRaw) is the Microsoft Visual C++ runtime, (c) Microsoft Corporation,
shared under the Visual Studio licence terms. The other licences are in LICENSE.txt and licenses\.
"@ -replace "`r?`n", "`r`n" | Set-Content "$stage/README.txt" -Encoding ascii

$zip = Join-Path $PSScriptRoot "dist/$name.zip"
if (Test-Path $zip) { Remove-Item $zip }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, 'Optimal', $true)
$sum = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'dist/SHA256SUMS.txt'), "$sum  $name.zip`n")

foreach ($f in @(Get-ChildItem $stage -File) + (Get-Item $zip)) { Write-Host ($f.Length.ToString('N0', [cultureinfo]::InvariantCulture).PadLeft(10) + " bytes  $($f.Name)") }
Write-Host "sha256 $sum"
