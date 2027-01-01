# Progress

Shared log for Claude Code, Codex and the owner. Read this and `docs/architecture.md` first. Commits use
`feat:`, `fix:`, `docs:` and `test:`, without attribution lines. Pushing `main` is approved.
`BLOODVERSE_PLAN.md` is the owner's file: do not commit changes to it.

## State

The native version does everything the web version did, and the web version is gone (it is in the Git history up
to `4bbdcbf`).

| Phase | State |
| --- | --- |
| 0 Toolchain | Done |
| 1 Inventory and graph | Done |
| 2 JavaScript, TypeScript and Blood | Done, compared with the TypeScript compiler |
| 3 Window and 3D city | Done |
| 4 Live updates and hardening | Done |
| 5 Release readiness | Done, except for the points below |

`test.ps1`: lint (one advice, a false positive), 56 core tests and 17 app tests pass. Measurements are in `docs/toolchain.md`.

## Not done

- No try with a screen reader.
- No try on a second computer, or on Linux or macOS.
- No installer, signature or release.

## Decisions

- 2027-01-01: Blood only. React, TypeScript, Node, Vite, Three.js and the local server were removed.
- Blood files are read as text. The compiler is not run on opened folders.
- Secret-looking names are counted, never shown.
- Programs are started by absolute path, never from the opened folder.
- PowerShell is used only to start the build and the tests.

- An opened project rises once. The animation is off when Windows' animation effects are off, and ends when the city is used.
- The view fits the city to the window until the person moves it.

## Ideas

Uses between Blood files, more languages, workspace packages as links, opening a grey block in the city.
