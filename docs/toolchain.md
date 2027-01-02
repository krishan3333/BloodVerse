# Toolchain

Checked on 2027-01-01 with Windows 11 x64, an Intel i9-13980HX, 32 GB of memory and an RTX 4060.

| Tool | Version | Needed for |
| --- | --- | --- |
| Blood | 0.0.26 (#2be6ca2d) | Everything. `build.ps1` refuses another version |
| Clang with `lld-link` | 16 or later | Building |
| MSVC C++ Build Tools and a Windows SDK | Visual Studio 2022, 10.0.22621.0 | Building |
| Git | 2.47.0 | Git status, and some tests |

The first build downloads Blood's own `ui`, `walk` and `watch` packages, which are locked in `package.lock`.
Later builds work offline.

`blood guide list` shows the offline guides. `blood show --docs NAME` and `blood map --sig PACKAGE` print exact
signatures. Run them inside `app/` to see the `ui` packages.

## Found out about Blood 0.0.26

- It refuses the headers of Windows SDK 10.0.26100 ("inline assembly keyword `__asm__` is not allowed"). Use 10.0.22621.
- The default processor is `x86-64-v3`, which needs AVX2. `build.ps1` sets `BLOOD_CPU=x86-64`.
- Finished programs need `vcruntime140.dll`, which a fresh Windows does not have. `package.ps1` puts it beside them.
- A store serves one command at a time and belongs to one workspace. Give commands that run together their own `--db`.
- `std.sys.Env` is refused in background tasks. `Fs`, `Process` and `Clock` are allowed.
- Arguments come from `std.os.args()`, without the program's name.
- In `ui`, `on_click` belongs to the container that is open, so it comes before the contents. `on_input` belongs to
  the container that was just closed, so it comes after.
- `View.canvas` holds 128 triangles. `View.tris` takes any number.
- `Shell.fd` does not wake a window on Windows. A short `set_idle_wait_ms` and a channel do the job without redrawing.
- A package can ask for programs without a console with the link flag `-Wl,/SUBSYSTEM:WINDOWS`. It is for the whole
  package, and `app` also holds the command line, so `build.ps1` sets that one byte in the finished window program.

## Measured

`bin\bloodverse-bench.exe`, release build, files just written:

| | 1,000 files | 10,000 files |
| --- | --- | --- |
| First scan | 0.22 s | 0.44 s |
| Scan after one change | 0.17 to 0.31 s | 0.51 s |
| Index and layout | 1 ms | 10 ms |
| Preparing one picture | 0.7 ms | 0.7 ms |

With 10,000 files open, the window used 324 MB and about 1% of one processor core when idle. The earlier web
version took 1.7 s and 12.3 s for the first scan.

The JavaScript and TypeScript reader was compared with TypeScript 6.0.3 on installed packages: `zod`, `three` (source
and examples), `typescript/lib`, `@types`, `react-dom` and `playwright-core/types`, 33,171 symbols together. The
differences found were fixed, and at the last comparison of each every symbol had the same name and lines. Eleven
imports in `@types` still differ. All are `.` or `./`, which BloodVerse follows to the folder's index file. These
packages guided the fixes, so other code may still show differences. The comparison script went with the web version.

Blood links were compared with the answers of `blood show --callers` on 2027-01-02, for this repository and the 15 Blood
packages it uses (`ui`, `walk`, `watch` and what they need). All 1,083 links between files were confirmed by the compiler.
The compiler knows about 400 more, such as through methods called on values. Of 61 links called possible, 60 were right.
Blood's own repository (9,578 files, 8,364 of them Blood) gave 119,151 links, 77 names that were not found, and no false
syntax errors.

The other languages were compared with their own tools on 2027-01-02. Nothing of the projects was run.

| Language | Project | Compared with | Result |
| --- | --- | --- | --- |
| Python | Django, 2,943 files | `ast` and the path finder of `importlib` | 9,121 of 9,125 links found. All 39,544 outline entries have the same name and lines |
| Python | Flask, 83 files | the same | 177 of 177 links found |
| Go | GitHub CLI, 1,722 files of all kinds | `go/types`, for Windows, Linux and macOS | 5,837 of 5,872 links found. The other 35 are in files with a name declared for each system |
| Rust | ripgrep (8 crates) and Tokio | the files that `rustc` reads | Every file is linked |

BloodVerse also gave 8 links in Django, 11 in Flask and 2 in GitHub CLI that the comparison did not. Those were read by
hand and are right: the tools were not told of every folder, skip a file with a
syntax error, or could not load an outside package. For Rust, only the files
of each crate were compared, not where each `use` leads. ripgrep has no path that is not found, and Tokio has 4.
