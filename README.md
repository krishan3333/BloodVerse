<div align="center">

<img src="docs/images/banner.png" alt="BloodVerse. Your codebase, as a living city." width="100%">

**See any project as a 3D city, and find out what a change will touch before you make it.**

![Windows 11](https://img.shields.io/badge/Windows-11-E52A3C?style=flat-square&labelColor=151518)
![Written in Blood 0.0.26](https://img.shields.io/badge/Blood-0.0.26-E52A3C?style=flat-square&labelColor=151518)
[![MIT license](https://img.shields.io/badge/License-MIT-E52A3C?style=flat-square&labelColor=151518)](LICENSE)
[![Pull requests welcome](https://img.shields.io/badge/PRs-welcome-E52A3C?style=flat-square&labelColor=151518)](CONTRIBUTING.md)

<a href="https://github.com/krishan3333/BloodVerse/releases/latest"><img src="docs/images/download.svg" alt="Download BloodVerse for Windows" width="300"></a>

<sub>Portable ZIP, 2.8 MB. Nothing to install.</sub>

[Features](#features) · [Install](#install) · [Controls](#controls) · [Languages](#language-support) · [Safety](#safety) · [Contribute](#contribute)

</div>

Every **building** is a file. Every **block** is a folder. **Taller** means more lines, and **lit towers** are the files
that the rest of the project leans on.

BloodVerse is a native Windows app written in [Blood](https://blood.exe). It works on your own computer: no server, no
account and no upload.

![The source of three.js as a city of 768 buildings, with the file list on the left and project totals on the right](docs/images/city.png)

<p align="center"><sub>The source of three.js: 768 files and 3,135 imports.</sub></p>

## See it in 26 seconds

<a href="docs/videos/bloodverse.mp4?raw=true"><img src="docs/images/tour.webp" alt="The camera flies to FileLoader.js. Nine files import it, and six more could be affected"></a>

[Play the video](docs/videos/bloodverse.mp4?raw=true). It shows BloodVerse drawing three.js, Flask, ripgrep, the GitHub
CLI, its own code and a made-up shop.

## Features

### See what a change will touch

Select a file. It turns white, the files that import it turn **red**, the files it imports turn **blue**, and everything
else steps back.

![FileLoader.js selected: nine files that import it in red, three files that it imports in blue, and its source on the right](docs/images/impact.png)

### Read a file without leaving the city

<img src="docs/images/inspector.png" alt="The inspector for pricing.ts: 2 files import it, 1 more is affected, 1 import, then the paths and the source" width="330" align="right">

The inspector answers three questions at the top:

- **Imported by:** which files use this one directly?
- **Also affected:** which files depend on it through others? Each one shows the path, such as *2 steps, through cart.ts*.
- **Imports:** what does this file need?

Below them are its language, size and Git status, an **outline** of its functions and types, and the **source**. Click a
name in the outline to jump to its definition.

This tells you what to test. Here, changing `pricing.ts` touches the cart and the invoice directly. It also touches the
checkout summary, which never mentions it.

<br clear="right">

### And the rest

<table>
<tr>
<td width="50%" valign="top">

**Show every import**

<img src="docs/images/imports.png" alt="Cables between buildings, blue where an import starts and red where it arrives">

**Show imports** draws a cable from each file to the ones it uses, blue at the start and red at the end.

</td>
<td width="50%" valign="top">

**Find a file**

<img src="docs/images/search.png" alt="A search for pricing, with one match lit in the city">

Press **Ctrl+F** and type part of a path. Matches light up in the city while you type.

</td>
</tr>
<tr>
<td valign="top">

**Review Git changes**

<img src="docs/images/changes.png" alt="Changed files listed on the left and lit in amber and green in a grey city">

Open **Changes** and colour by **Git status** to see where your work is.

</td>
<td valign="top">

**Filter by language**

<img src="docs/images/languages.png" alt="Only the TypeScript files are lit, in blue">

Roofs show each file's language. Click a language to light only its files.

</td>
</tr>
<tr>
<td valign="top">

**Spot broken code**

<img src="docs/images/problems.png" alt="A magenta diamond above broken.ts, with the message that a bracket is not closed on line 1">

A magenta diamond marks files with brackets, text or comments that never close, and Git conflicts.

</td>
<td valign="top">

**Find imports that go in a circle**

<img src="docs/images/circles.png" alt="The inspector lists helpers.py and wrappers.py as a possible circle">

The inspector shows files that need each other. Here are two from Flask.

</td>
</tr>
</table>

**Also:** the city follows your edits while you work · **Export JSON** saves the graph without any source text · a
[command line](#command-line) gives the same answers to scripts.

### What the colours mean

| In the city | Meaning |
| --- | --- |
| White building | The selected file |
| Red building and cable | A file that imports it |
| Blue building and cable | A file that it imports |
| Green triangle | Added or untracked |
| Amber disc | Modified or renamed |
| Magenta diamond | Broken code, or a Git conflict |

## Install

1. **[Download the ZIP](https://github.com/krishan3333/BloodVerse/releases/latest)** for 64-bit Windows 11.
2. Unpack it where you like.
3. Start `bloodverse.exe` and choose **Open a folder**, or drop a folder on `bloodverse.exe`.

There is nothing else to install: no Blood, no compiler, no runtime. Git is optional and adds the status of each file. The ZIP
is 2.8 MB, and 5.4 MB when unpacked.

Windows may say "Windows protected your PC", because the programs are not signed. Compare the ZIP with `SHA256SUMS.txt` on the
release page, then choose **More info** and **Run anyway**:

```powershell
Get-FileHash BloodVerse-0.3.0-windows-x64.zip
```

To remove BloodVerse, delete its folder.

![The start screen, with the BloodVerse logo, a button to open a folder and a skyline](docs/images/start.png)

### Build it yourself

You need **Blood 0.0.26** and its C toolchain. [Toolchain](docs/toolchain.md) lists the exact versions.

```powershell
git clone https://github.com/krishan3333/BloodVerse.git
cd BloodVerse
powershell -ExecutionPolicy Bypass -File build.ps1
bin\bloodverse.exe "C:\path\to\project"
```

### Try the sample

Open the folder `fixtures\mixed-repo` of this repository.

1. Press **Ctrl+F**, type `session.ts` and select `src/session.ts`.
2. **Imported by** lists `src/auth.ts`.
3. **May also be affected** lists `src/index.ts` and `src/main.ts`, which depend on it through `auth.ts`.
4. Select `current` in **Outline** to jump to its definition.

The magenta diamond on `broken.ts` is there on purpose.

## Controls

| Do this | To |
| --- | --- |
| Drag, or the arrow keys | Turn the city |
| Right drag, or Shift and drag | Move over the ground |
| Wheel, or Page Up and Page Down | Go closer or further |
| Click a building or a file in the list | Inspect it |
| Click a language | Show only that language |
| Ctrl+F | Search by path |
| Ctrl+O | Open a folder |
| Ctrl+E | Export the graph as JSON |
| F5 | Rescan the folder |
| Home | See the whole city again |
| Esc | Clear the selection, then the filters |

### Command line

```powershell
bloodverse-cli.exe scan FOLDER            # the graph as JSON
bloodverse-cli.exe impact FOLDER FILE     # what depends on FILE
bloodverse-cli.exe cycles FOLDER          # files that import each other in a circle
```

## Language support

![helpers.py of Flask selected: ten files import it, 65 more may be affected](docs/images/python.png)

<p align="center"><sub>Flask: changing helpers.py touches ten files directly, and may affect 65 more.</sub></p>

| Files | Size, lines, Git status | Outline | Imports and impact | Structural errors |
| --- | :-: | :-: | :-: | :-: |
| JavaScript, TypeScript, JSX, TSX | ✓ | ✓ | ✓ | ✓ |
| Python | ✓ | ✓ | ✓ | ✓ |
| Rust | ✓ | ✓ | ✓ | ✓ |
| Go | ✓ | ✓ | ✓ | ✓ |
| Blood | ✓ | ✓ | ✓ | ✓ |
| Everything else | ✓ | | | |

A link is drawn only when the text proves it. Names that are missing, declared in several files, or only possible are
listed apart in the inspector, and never count as an impact.

Java, Kotlin, Swift, C, C++, C#, Ruby, PHP, Vue, Svelte, CSS, HTML, SQL and others are recognised by file name and have
colours of their own. The inspector says "Size and language only" for them. Want imports for one of them?
[Adding a language](docs/architecture.md#adding-a-language) takes five steps.

### How well it was checked

The links were compared with the languages' own tools: every one of BloodVerse's 1,083 links in Blood code was confirmed by the
Blood compiler, and 9,121 of 9,125 links in Django match Python's own parser. [Toolchain](docs/toolchain.md#measured) has
all results, also the misses.

## Speed

| | 1,000 files | 10,000 files | Django, 7,061 files |
| --- | --- | --- | --- |
| First scan | 0.06 s | 0.22 s | 0.63 s |
| After you save a file | 0.05 s | 0.08 s | |
| Scan with nothing changed | 0.05 s | 0.10 s | 0.32 s |

Measured on an Intel Core i9-13980HX. The window waits 0.4 seconds after your last change before it looks, which is not counted here.
The first time Windows sees new files, its virus scanner can make a scan much slower.
[Performance](docs/performance.md) has the method, the numbers before the last changes, drawing and memory.

A scan stops at 10,000 files. The city shows up to 1,000 buildings and 400 import cables, and folders past that become
single blocks. [Limits](docs/limitations.md) has the details.

## Safety

- Nothing in the opened folder is run, and nothing is written to it.
- Files that look like secrets, such as `.env` and private keys, are counted but never named or read.
- Links and junctions are not followed. Files that Git ignores are left out.
- Git is started with the repository's own hooks, filters and monitor switched off.
- The exported graph has relative paths and no source text.

## Contribute

Bug reports, fixes, new languages and better documentation are all welcome.

1. Fork the repository, and make a branch.
2. Make the change, and add a test that fails without it.
3. Run `powershell -ExecutionPolicy Bypass -File test.ps1`. Every line must start with `ok`.
4. Open a pull request against `main`, with a picture if the window looks different.

[CONTRIBUTING.md](CONTRIBUTING.md) has the full guide, and [Architecture](docs/architecture.md) explains each file and
what each colour means.

## License

[MIT](LICENSE). You may use, change and share BloodVerse, as long as you keep the copyright notice.
