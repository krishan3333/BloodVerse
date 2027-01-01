# Toolchain

Verified on 2027-01-01, Windows 11 x64, Intel i9-13980HX, 32 GB RAM.

| Tool | Version | Notes |
| --- | --- | --- |
| Blood | 0.0.26 (#2be6ca2d) | Pinned in `engine/package.blood`; `scripts/build.mjs` refuses any other version |
| Node.js | 22.18.0 | Runs the TypeScript sources directly |
| npm | 11.12.1 | |
| Git | 2.47.0.windows.2 | Optional at run time |
| TypeScript | 6.0.3 | 7.x no longer ships the in-process compiler API that the JS/TS adapter uses |
| Playwright | 1.61.1 | Matches the Chromium build already installed on this machine |

Blood builds on Windows also need Clang 16+ with `lld-link` (found in `C:\Program Files\LLVM\bin`), the
MSVC C++ Build Tools and a Windows SDK (Visual Studio 2022 and 10.0.22621.0 here).

The installed Blood skill is `%LOCALAPPDATA%\Programs\Blood\share\blood\skill\SKILL.md`. `blood guide list`
shows the offline guides; `blood map --sig 'std.json.*'` prints exact standard library signatures.

## Commands

```powershell
npm install
npm run build:engine      # native engine -> bin\bloodverse-engine.exe
cd engine; blood test     # engine unit tests
cd engine; blood lint
bin\bloodverse-engine.exe scan "C:\path\with spaces"
```

The engine uses Blood's own `walk` package (locked in `engine/package.lock`) for `.gitignore` rules. The
first build on a new machine downloads it from the Blood repository; later builds work offline.

## Verified behaviour that shaped the design

- Native executables take arguments with spaces and Unicode, read stdin, and return their exit status.
- `std.json` skips unknown fields on decode, and decodes a missing or null `Option` as `.None`.
- `std.sys.Fs.list` and `lstat` report Windows junctions as `Symlink`, so the scanner can refuse them.
- `read_regular_bounded_nofollow` refuses a link in the last path part only. A junction in a parent folder is
  still followed, so the bridge compares the canonical path before each source read.
- A Blood store serves one command at a time and belongs to one workspace. Running `blood test` and
  `blood build` together on one store fails with `source was superseded by a newer owner`; give each its own `--db`.
- `blood pkg` refuses `--db`.
- `blood --json map --outline FILE...` lists definitions per file, without line numbers. `--deps` printed the same
  outline and no import edges, so the Blood adapter provides outlines only.
