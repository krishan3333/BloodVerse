# Progress

Shared log for Claude Code, Codex and the project owner. Read `BLOODVERSE_PLAN.md` first, then this file.
Update it at the end of each phase. Commits use `feat:` / `fix:` / `docs:` / `test:`. Do not push without the owner's approval.

## Phase 0 - toolchain: done

- [x] Versions checked; installed Blood skill and guides read (`docs/toolchain.md`)
- [x] Scaffold, test, native build and run
- [x] JSON round trip, arguments, folder listing, bounded reads, exit codes, launch from Node with spaces and Unicode in paths
- [x] npm workspace, shared protocol, `.gitignore`, this file
- **Gate passed:** the native Blood executable runs on Windows and exchanges JSON with Node.

## Phase 1 - inventory and graph: in progress

- [x] Blood scanner, path policy, graph and impact (`blood test`: 16 passed; `blood lint`: 0 findings)
- [x] Bridge runner, protocol validation, Git status, language detection (typechecks; scans this repository)
- [ ] Fixtures and tests for the bridge, Git hardening, path containment and ignored content

## Phase 2 - language intelligence: in progress

- [x] JS/TS adapter and Blood outline adapter written; real edges seen when scanning this repository
- [ ] Adapter tests against a known fixture

## Phases 3-5: not started

## Decisions

- Traversal is our own code; `.gitignore` matching comes from Blood's official `walk` package.
- Secret-looking names are only counted, never named, in any output.
- The bridge looks programs up as absolute paths outside the scanned folder, because Windows searches the working folder first.
- Git runs with the repository's own monitor, hooks and filters disabled, and without index writes.
- The Blood adapter runs only with `--trust-blood`.

## Known failures

None recorded.

## Next task

Write the fixture and the protocol, adapter and bridge tests, then close the gates of phases 1 and 2.
