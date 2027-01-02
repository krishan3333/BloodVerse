# BloodVerse

BloodVerse turns a project folder into a **3D city**. Each building represents a file, and each block
groups files in a folder. Select a building to read its source and see which files depend on it.

[![Watch the 48-second BloodVerse tour of a neon city with glowing towers and import connections](docs/images/tour.webp)](docs/videos/bloodverse.mp4?raw=true)

[Watch or download the tour](docs/videos/bloodverse.mp4?raw=true) · [MP4 file](docs/videos/bloodverse.mp4) · 48 seconds · 1080p · 9.6 MB

**What needs testing if you change `pricing.ts`?** In the video's sample storefront, the cart and invoice
import it directly. The checkout summary uses the cart, so it may need testing too. BloodVerse shows
all three paths and lets you jump from a function name to its definition.

BloodVerse is a native Windows app written in [Blood](https://blood.exe). It scans files locally,
resolves JavaScript and TypeScript imports, and draws the resulting graph. It needs no server,
account or upload.

## Start

You need Windows 11, Blood 0.0.26 and its C toolchain ([details](docs/toolchain.md)). Git is optional.

```powershell
git clone https://github.com/krishan3333/BloodVerse.git
cd BloodVerse
powershell -ExecutionPolicy Bypass -File build.ps1
bin\bloodverse.exe "C:\path\to\project"
```

You can also launch `bin\bloodverse.exe` and choose **Open a folder**.

### Try the included sample

After building, open the [small project included in this repository](fixtures/mixed-repo).

```powershell
bin\bloodverse.exe fixtures\mixed-repo
```

1. Press **Ctrl+F**, type `session.ts`, then select `src/session.ts`.
2. Look under **Imported by**. The file `src/auth.ts` imports `session.ts` directly.
3. Check **May also be affected**. Both `src/index.ts` and `src/main.ts` depend on it through `auth.ts`.
4. Select `current` in **Outline** to jump to its definition. The red diamond on `broken.ts` marks an
   intentional error in this sample.

## Review a change

| In the tour | What to do |
| --- | --- |
| 0:07 · Explore | Drag to rotate and scroll to zoom. Taller buildings have more lines. Click a language to filter the view. |
| 0:10 · Read the lights | Check **Signs** in the **Language** view. In this project, glowing towers mark the most imported files. When BloodVerse finds few imports, it highlights the longest files instead. |
| 0:12 · Trace imports | Choose **Show imports** to see connections across the city. Select a file to see what it imports in **cyan** and which files import it in **pink**. |
| 0:15 · Find a file | Press **Ctrl+F** and search for a path. Selecting `pricing.ts` in the demo highlights its tower in white and dims unrelated files. |
| 0:23 · Plan tests | Follow the paths in **May also be affected** to find indirect dependencies and decide which tests to run. |
| 0:31 · Review Git changes | Open **Changes** to list changed paths. Switch **Colour by** to **Git status** to locate them in the city. |
| 0:37 · Follow edits | Save in your editor. While watching for changes, BloodVerse refreshes the view and keeps your selection if the file still exists. |
| 0:40 · Export | Choose **Export JSON** to save a graph with relative paths and import relationships, without source text. |

Green triangles mark added or untracked files. Amber discs mark modified or renamed files.
Red diamonds flag structural errors or Git conflicts.

<details>
<summary>See a larger project with 780 files from three.js</summary>

![The three.js file tree, city and project totals](docs/images/city.png)

![FileLoader.js selected in white, with its direct importers in pink and its imports in cyan](docs/images/impact.png)

</details>

## Controls

| Do this | To |
| --- | --- |
| Drag, or the arrow keys | Turn the city |
| Right drag, or Shift and drag | Move over the ground |
| Wheel, or Page Up and Page Down | Go closer or further |
| Click a building or a file in the list | Inspect its outline, imports, importers and source |
| Ctrl+F | Search by path |
| Click a language | Show only that language |
| Esc | Clear the selection, then the filters |
| Home | See the whole city again |
| F5 | Rescan the folder |
| Ctrl+O | Open a folder |
| Ctrl+E | Export the graph as JSON |

## Command line

```powershell
bin\bloodverse-cli.exe scan FOLDER            # the graph as JSON
bin\bloodverse-cli.exe impact FOLDER FILE     # what depends on FILE
bin\bloodverse-cli.exe impact fixtures\mixed-repo src/session.ts
```

The last command returns one direct importer and two indirect importers, matching the sample above.

## What it reads

| Files | Shown |
| --- | --- |
| JavaScript, TypeScript, JSX, TSX | Outline, imports, structural errors |
| Blood | Outline |
| Everything else | Size, lines, language, Git status |

The default scan stops at 10,000 files. The city displays up to 1,000 buildings and 400 import connections.
Large folders can appear as a single block. You can still search for individual scanned files.
See [limits](docs/limitations.md) for details.

## Safety

- Nothing in the opened folder is run, and nothing is written to it.
- Files that look like secrets, such as `.env` and private keys, are counted but never named or read.
- Links and junctions are not followed. Files that Git ignores are left out.
- Git is started with the repository's own hooks, filters and monitor switched off.
- The exported graph has relative paths and no source text.

## Contribute

Found a bug, or want to add something? Pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to
build, test and send a change.

More to read: [How it is built](docs/architecture.md) · [Limits](docs/limitations.md) · [Toolchain](docs/toolchain.md)

## License

[MIT](LICENSE). You may use, change and share BloodVerse, as long as you keep the copyright notice.
