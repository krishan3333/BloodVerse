# BloodVerse

See a codebase as a 3D city. Each building is a file, each block is a folder, and arrows show which file
imports which. Pick a file to see who depends on it and what a change might reach.

BloodVerse is a native desktop program written in [Blood](https://blood.exe): the scanner, the JavaScript and
TypeScript reader, the 3D view, the window and the file watcher. There is no browser, server, account or upload.

![The source of three.js as a city](docs/images/city.png)

![One file selected, with its importers in orange](docs/images/impact.png)

## Start

You need Windows 11, Blood 0.0.26 and its C toolchain ([details](docs/toolchain.md)). Git is optional.

```powershell
git clone https://github.com/krishan3333/BloodVerse.git
cd BloodVerse
powershell -ExecutionPolicy Bypass -File build.ps1
bin\bloodverse.exe "C:\path\to\project"
```

Without a folder, the window opens on a start screen, and **Open folder** asks for one.

## Use

| Do this | To |
| --- | --- |
| Drag, or the arrow keys | Turn the city |
| Right drag, or Shift and drag | Move over the ground |
| Wheel, or Page Up and Page Down | Go closer or further |
| Click a building or a file in the list | Select it: outline, imports, importers and source |
| Ctrl+F | Search by path |
| Click a language | Show only that language |
| Esc | Clear the selection, then the filters |
| Home | See the whole city again |
| F5 | Scan again. Changes are also noticed by themselves |
| Ctrl+O, Ctrl+E | Open a folder, export the graph as JSON |

Taller buildings have more lines, on a logarithmic scale. Blue arrows are what the selected file imports, and
orange ones are the files that import it. A sign above a building means: green triangle, added or untracked;
amber disc, modified; red diamond, broken code or a Git conflict.

There is a command line too:

```powershell
bin\bloodverse-cli.exe scan FOLDER            # the graph as JSON
bin\bloodverse-cli.exe impact FOLDER FILE     # what depends on FILE
```

## What it reads

| Files | Shown |
| --- | --- |
| JavaScript, TypeScript, JSX, TSX | Outline, imports, structural errors |
| Blood | Outline |
| Everything else | Size, lines, language, Git status |

## Safety

- Nothing in the opened folder is run, and nothing is written to it.
- Files that look like secrets, such as `.env` and private keys, are counted but never named or read.
- Links and junctions are not followed. Files that Git ignores are left out.
- Git is started with the repository's own hooks, filters and monitor switched off.
- The exported graph has relative paths and no source text.

## Work on it

```powershell
powershell -ExecutionPolicy Bypass -File test.ps1          # lint and all tests, about 15 seconds
powershell -ExecutionPolicy Bypass -File build.ps1 -All    # also builds the benchmark
bin\bloodverse-bench.exe 10000
```

[How it is built](docs/architecture.md) · [Limits](docs/limitations.md) · [Toolchain](docs/toolchain.md) · [Progress](PROGRESS.md)
