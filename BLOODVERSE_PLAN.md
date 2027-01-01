# BloodVerse — implementation plan

**Status:** Not started. This is the shared build specification for Claude Code, Codex and the project owner.
**Project directory:** `D:\1.blood.exe\bloodverse`
**Initial target:** Local-first Windows x64 application, with Linux/macOS portability where practical.
**Verified on the owner's laptop:** Blood 0.0.26, Node.js 22.18.0, Git 2.47.0. The project directory was empty at inspection.
**Product:** An interactive 3D codebase explorer and change-impact dashboard for developers using AI coding agents.

## 1. Instructions for the coding agent

Read this entire document before modifying files. Inspect the project directory and any existing work. Do not erase or regenerate another agent's work. Start at Phase 0, verify the toolchain with actual commands, and implement the MVP one phase at a time. Do not stop after producing scaffolding or screenshots: deliver working behavior and tests. Keep a `PROGRESS.md` with completed checkboxes, exact commands, test results, known failures, decisions, and the next task. Update it at the end of each phase so another agent can resume.

- Blood is the core engine, not just a marketing label. Do not silently replace it with TypeScript, Rust, or another language.
- Blood is still pre-alpha. Pin the verified toolchain version and inspect its bundled official skill and standard library before writing any Blood syntax or APIs. Do not hallucinate APIs from other languages.
- Prefer small changes with independently testable boundaries. If a Blood capability is blocked, document the exact command/error and a narrow workaround; don't pretend it works. A mocked graph may unblock UI development, but label it Demo and never pass it off as a real scan.
- Avoid installing global tools, upgrading Blood, deleting files, publishing, or committing/pushing to a remote without the owner's approval. Preserve existing files.
- No AI API, paid API, accounts, external database, telemetry, or cloud upload is required for the MVP.

## 2. Product experience

A developer opens an existing local project (Next.js, Python, Blood, etc.) in BloodVerse. They get a 3D city that actually reflects that repository. A district represents a folder; a building represents a source file; taller buildings represent more lines of code. Selecting a building shows the real relative path, language, source preview, functions/classes when supported, imports, incoming dependencies and Git status. A developer can search for a file, trace its dependents, and see buildings appear, change or disappear while Claude or Codex edits the project.

User story: “Claude just edited my auth module. I want to see what changed, what imports that module, and open the relevant code without hunting through dozens of files.”

### MVP must have

1. Launch from a terminal against one explicitly selected local folder. Load and switch repositories by stopping/relaunching with a different root at first.
2. Recursive read-only scan respecting ignored directories, repository ignore rules, file size limits, and root boundaries.
3. Language detection; real file/folder graph for supported and unsupported languages.
4. JS/TS/JSX/TSX syntax outline and project-local static import/export analysis; Blood file support and compiler-based outline when available and safe.
5. Interactive 3D code city with orbit, zoom, pan, selection, search, focus, filters and reverse-dependency highlighting. Accessible file tree/list fallback.
6. Read-only source panel with line numbers and metadata. No editing or code evaluation.
7. Live changes from an external editor/agent, including added, changed, deleted files, and Git working-tree status.
8. Clearly distinguish resolved dependencies, unresolved imports, parse errors, and unsupported analysis. Show known limitations.
9. Export graph JSON locally, by explicit action, without embedding source contents or absolute paths.

### Later (explicitly outside MVP)

Remote GitHub import, VS Code extension, deep call graph, exact semantic reference analysis, dynamic/runtime profiling, Git commit timeline playback, AI agent integrations and attribution, additional language adapters, desktop packaging, cross-repo diagrams, teams/cloud, billing. Add these only after the basic local engine works. File watchers see modifications from all editors; the MVP cannot tell which AI agent caused a change. Never infer agent identity from a file diff.

## 3. Technical architecture

| Component | Choice | Responsibility |
| --- | --- | --- |
| Core engine | Blood native CLI | Filesystem scanning, file metadata, graph normalization and adjacency, validation, dependency traversal, graph serialization; eventually incremental indexing |
| Language adapters | TypeScript compiler API for JS/TS; Tree-sitter for future syntax adapters; Blood CLI for verified Blood packages | Extract language-specific outlines/imports. Resolve only cases justified by parser or language tooling. |
| Local bridge | Node.js + TypeScript | Spawn Blood, invoke adapters, manage process lifecycles and file watch, local read-only source endpoint, Git commands, send updates to UI |
| Browser UI | Vite, React, TypeScript, Tailwind CSS | Local application shell, file tree, data panels, search, accessible interaction |
| 3D renderer | Three.js via React Three Fiber and Drei | Deterministic city layout, camera, instanced buildings, selection and edges |
| State | Zustand or small React store | Selected node, filters, graph revision, camera target, UI settings |
| Contracts | Versioned JSON + runtime validation (e.g. Zod on TS side) | Shared engine/bridge/UI data format |
| Testing | Blood test, Vitest, Playwright, fixtures | Engine unit tests, adapter contract tests, integration and browser smoke tests |

Data flow: selected root -> Blood inventory -> language adapters -> Blood graph build/validation -> local bridge -> React 3D city. Watch events -> debounce -> changed file reanalysis -> graph revision -> UI refresh. Keep Git and parser logic modular. Use Node only as glue where the Blood libraries are immature. JSON over stdin/stdout or files is the first integration boundary; FFI/WASM are optional future work. No requirement for an experimental native GUI library.

### Proposed layout (adapt only if justified)

```text
bloodverse/
  BLOODVERSE_PLAN.md
  PROGRESS.md
  README.md
  .gitignore
  package.json                # root npm scripts/workspaces
  package-lock.json
  engine/
    package.blood             # generated by supported Blood tooling
    src/                      # adapt to real scaffold structure
    tests/
  packages/
    protocol/                 # schema, types, fixtures, validators
    adapters/                 # language registry, JS/TS + Blood
  apps/
    bridge/                   # CLI, process runner, watcher, local HTTP
    web/                      # React / Three.js
  fixtures/
    mixed-repo/               # small controlled mixed-language sample
    large-generated/          # generated locally, not committed
    unsafe-paths/             # safe edge-case test generator
  scripts/                    # build, launch, generate benchmark fixtures
  docs/
    architecture.md
    toolchain.md
    limitations.md
```

Prefer npm workspaces to a complex monorepo framework. Lock dependencies. Target current installed Node version and confirm dependency compatibility. Keep engine output separate from user repositories, e.g. in an app-owned temporary/cache directory; no generated files inside scanned repos.

## 4. Blood implementation requirements

1. Make a tiny native CLI using the installed Blood version's actual project scaffold. Prove arguments, directory traversal, file I/O, JSON encoding/decoding, stdout/stderr and nonzero failure behavior independently.
2. Implement a scanner that accepts a root and an allowed/ignored path policy. Return normalized relative file paths, type/size, language, line counts when readable, and skipped/error summaries. Do not read entire huge/binary files. Prefer verified std modules and reuse before creating helpers.
3. Implement graph merge/build: consume the inventory and normalized adapter facts, construct stable node/edge IDs, validate each edge, deduplicate, build reverse adjacency, compute transitive dependents with visited sets, emit deterministic sorted output.
4. Expose a versioned process contract; example proposed commands below are OUR CLI design, not existing Blood commands. Validate exact native binary launch/build instructions against 0.0.26.
   - `bloodverse-engine scan <root>`: inventory JSON.
   - `bloodverse-engine graph`: consume inventory + adapter facts, output graph JSON.
   - `bloodverse-engine impact`: consume graph + node ID, return reachable inbound nodes and depth.
5. stdout = machine protocol only; stderr = concise diagnostics. Bridge must check exit codes, enforce output/time limits, support cancellation, and avoid shell interpolation.
6. If a particular I/O operation is missing on Windows, keep the graph computation native in Blood and let the bridge perform only the missing OS operation. Record exactly why and test the resulting boundary. If even core graph work cannot compile, mark Phase 0 blocked and report rather than creating a fake engine.
7. On Blood source files, detect .blood without guessing parser semantics. On an explicitly trusted Blood package, test documented `blood map --outline` and `blood map --deps` against the installed version. Validate command syntax/output and use a version-specific adapter; do not assume JSON or complete symbol-level relationships. Do not run build scripts, dependencies or package code on untrusted repos. If analysis is unsupported, retain file/folder view and an explicit Basic badge.

## 5. Language support model

A common adapter interface returns facts, not UI objects. A language registry maps extensions (including compound suffixes) to an adapter. On unknown source files, fall back to generic inventory; never execute scanned code.

- **Basic (all folders/readable texts):** file/folder nodes, sizes, line counts, generic metadata, Git status and live updates. Binaries may be shown as metadata or skipped; secrets/denied paths never shown.
- **JS/TS first:** use TypeScript compiler API to parse .js, .jsx, .ts, .tsx; list functions, methods, classes, and source ranges; extract static imports, re-exports, literal dynamic imports/require where supported. Resolve relative paths, index files, and tsconfig path aliases using verified compiler module-resolution APIs. Restrict target paths to the scanned inventory. External packages are recorded separately and unresolved nonliteral imports are explicit. Do not claim semantic call graph.
- **Blood:** file/folder view plus verified compiler mapping on trusted fixtures/projects, as above. If native tooling can't provide imports, show outline-only; report actual capability.
- **Next:** Python via Tree-sitter, then Go/Rust/Java/C/C++. Tree-sitter gives syntax, not guaranteed semantic relationships. Add each adapter with fixtures and documented capabilities. Future LSP/specialized analyzer may add symbol references and call hierarchy as confidence allows.
- Polyglot repos can contain any mix of languages. Dependency lines must reflect extracted evidence, not guessed relationships. No fake edges for unsupported languages.

Adapter contract (TypeScript illustration; implementation can refine names):
```ts
interface LanguageAdapter {
  id: string;
  extensions: string[];
  analyze(file: InventoryFile, context: AnalysisContext): Promise<AnalysisResult>;
}
// AnalysisResult: symbols, import facts, diagnostics, support level.
// Facts carry path and source location; only normalized graph builder links IDs.
```

## 6. Graph and protocol contract

Define protocol version 1 and validate all fields at boundaries. Example conceptual response (not an output from Blood):

```json
{
  "schemaVersion": 1,
  "revision": 1,
  "project": {"name": "example", "engineVersion": "0.1.0"},
  "nodes": [
    {"id": "folder:src", "kind": "folder", "path": "src", "name": "src"},
    {"id": "file:src/main.ts", "kind": "file", "path": "src/main.ts", "name": "main.ts", "parentId": "folder:src", "language": "typescript", "loc": 40, "bytes": 1024, "analysis": "outline-imports", "gitStatus": "modified"},
    {"id": "file:src/auth.ts", "kind": "file", "path": "src/auth.ts", "name": "auth.ts", "parentId": "folder:src", "language": "typescript", "loc": 18, "bytes": 512, "analysis": "outline-imports", "gitStatus": "clean"}
  ],
  "edges": [
    {"id": "e1", "from": "file:src/main.ts", "to": "file:src/auth.ts", "kind": "imports", "evidence": {"line": 1, "specifier": "./auth"}, "confidence": "resolved-static"}
  ],
  "diagnostics": [],
  "stats": {"files": 2, "folders": 1, "skipped": 0, "unresolvedImports": 0}
}
```

- Normalize paths relative to the selected root, slash-separated even on Windows. Prevent traversal. Preserve display casing; handle platform case rules consistently.
- Node IDs use kind+canonical relative path; symbols use file ID + scoped name + source range/ordinal. Symbol IDs may change when edited; preserve file selection by file ID.
- Model folders/files initially; symbols can live in a file outline instead of flooding the city. Keep source content separate. Parent links handle containment; edge direction is importer -> imported file. Import graph is not call graph.
- Distinguish actual parser diagnostics from Git status, and unresolved imports from errors. Source positions are 1-based in UI; document conversion from parser offsets/Unicode.
- Impact = reverse imports reachable from chosen file. Include direct vs transitive depth and cycle-safe traversal. It is potential impact, not proof of runtime behavior.
- Add deterministic graph serialization, fixture examples and schema compatibility rules. Bridge sends a monotonic revision number for each successful update; UI ignores stale revisions.

## 7. Local security and performance

- Explicit root selection. Treat every scanned repo as untrusted data. Never run its scripts, install dependencies, run hooks, import JS modules, evaluate code, or clone automatically. No secret scanning/upload feature.
- Do not traverse symlinks, junctions, reparse points or external roots. Validate canonical paths, and test traversal on Windows and POSIX. Revalidate before each source read.
- By default skip .git, node_modules, vendor, .next, dist, build, target, coverage, .cache, generated assets and hidden secret paths. Exclude .env and .env.*, private keys, credentials and similar sensitive names. Honor nested .gitignore or use Git inventory if available with a documented non-Git fallback. Avoid reading ignored content. Never imply all secrets can be detected by filenames; source is local and never logged or uploaded.
- Use safe subprocess argument arrays (no shell), explicit executable paths, timeouts, cancellation, file-size limits, stdout caps. Avoid Git operations that invoke user-provided hooks or repo code; restrict to read-only inventory/status. Do not fetch or install repo dependencies.
- Keep bridge on 127.0.0.1 only. Use a single same-origin UI/API, unpredictable per-session auth token, strict Host/Origin validation (including WebSocket if used), no permissive CORS. Never expose local file API publicly. Source endpoint accepts an indexed node ID, never an arbitrary filesystem path; cap preview size. No writes to scanned repos.
- Initial suggested tunable bounds: 10,000 indexed files, 1 MiB per parsed text file, 256 KiB source preview, 1,000 visible 3D buildings by default. Show skipped counts and partial result messaging, allow safe cancellation. Keep large-file and unsupported reasons explicit.
- Debounce watch updates (300–500 ms), coalesce bursts, ignore app outputs and repo ignored paths, check deletions/renames, avoid reindexing on every keystroke. Start with robust debounced full rescan if incremental native IO is difficult; then reanalyze changed files, update incoming edges, fall back to full rescan on path-alias/config changes. Invalidate stale results.
- Render with instancing, collision-free deterministic folder layout, selective dependency rendering, level-of-detail/cluster view, no labels on every building. Memory and FPS must be measured, not guessed.

## 8. UI design specification

A professional local developer tool, not a generic SaaS landing page.

- Default dark theme: charcoal canvas, muted slate panels, readable light labels. Cyan selection accent, green additions, amber modifications, red parse errors/deletions (with distinct icons/patterns). Provide a legend and color-independent states. Avoid excessive glow.
- Top toolbar: repo name, scan status, language filter, search, reset camera, switch 2D/file-tree view, export graph.
- Left panel: expandable folder/file tree, search results, changed-files list.
- Main canvas: isometric starting camera; districts defined by real folder hierarchy; buildings laid out deterministically within districts; height = capped/log-scaled LOC, color = language or change mode. Roads/arcs only for selected edges and clearly directed. Orbit/pan/zoom, click select, focus, reset; keyboard accessible alternative.
- Right inspector: path, language, line count, Git status, parser capability, symbols, direct imports, dependents, potential impact, source preview with line highlighting.
- Bottom status strip: number of indexed/skipped files, languages, scan time, graph revision, watcher state.
- Empty, loading, error, large-project partial, no Git, and unsupported-language states should be real and clear. Never render invented data outside explicitly labeled demo mode.
- Start with a stable district grid rather than physics simulation. Retain camera and selection on updates; when selected node deleted, show a clear status and clear selection.

## 9. Local bridge interface (proposed)

Implement or adapt these routes behind the loopback-only, token-protected app server. Validate schemas, enforce limits, return structured errors and avoid logging source.

- `GET /api/health`: bridge, engine and adapter status, version.
- `GET /api/graph`: latest graph and revision.
- `GET /api/source/:nodeId`: read-only capped source preview, verified node ID; encode URL path safely.
- `GET /api/impact/:nodeId`: computed native reverse-dependency result.
- `POST /api/rescan`: explicit scan of already-bound root, not arbitrary path.
- `GET /api/events`: SSE or same-origin authenticated WebSocket; send revision/change summary, not source.
- `GET /api/export`: metadata-only graph JSON, no source content or absolute roots.

For local dev, ensure the API and frontend can start together with one root command; prefer a single server serving the built UI for release. Do not expose the local filesystem through Vite's dev server. Use same-origin proxy during development. A single root and session per process is enough initially.

## 10. Implementation phases and acceptance gates

### Phase 0 — prove the toolchain (start here)

- [ ] Check `blood --version`, `node --version`, `npm --version`, `git --version`; confirm 0.0.26 compatibility. Locate bundled Blood skill and official docs.
- [ ] Read installed Blood skill. Use supported scaffold and a minimal program; run a Blood test and compile/run a native executable. Confirm real executable path and exact command sequence.
- [ ] Prove JSON round trip, CLI arguments, filesystem enumeration/read, and native process invocation from Node with paths containing spaces. Pin versions and save reproducible commands in `docs/toolchain.md`.
- [ ] Set up npm workspace, shared protocol, repository README, .gitignore, and `PROGRESS.md`.
- **Gate:** Native Blood executable genuinely runs under Windows and exchanges valid JSON with Node. If not, record the actual blocker; no claim of a Blood-based implementation.

### Phase 1 — real local inventory and graph

- [ ] Implement Blood scanner, path policy, deterministic inventory and graph/impact operations.
- [ ] Implement bridge runner, protocol validation, Git ignore/inventory/status logic, generic language detection.
- [ ] Build fixtures (nested folders, mixed languages, circular imports, ignored/generated paths, non-Git, spaces/Unicode, malformed/binary input).
- [ ] Use CLI to scan a fixture and emit real graph; add tests for path containment, ignored content and cycle-safe graph traversal.
- **Gate:** Same fixture produces deterministic graph on repeated scans; paths and counts match actual files, excluded secrets not read, no repository modifications.

### Phase 2 — language intelligence

- [ ] Implement JS/TS adapter with real AST and static import resolution, source ranges and outlines.
- [ ] Add Blood adapter using tested official command output only for trusted projects; degrade to Basic with a reason if unavailable.
- [ ] Merge facts via native graph engine. Test relative/alias imports, re-exports, unresolved externals, malformed syntax, circular edges and unknown languages.
- **Gate:** Expected imports and reverse dependencies match a small known fixture. Unresolved relationships are visibly distinct from confirmed edges. No fabricated call graph.

### Phase 3 — visual MVP

- [ ] Build React UI and file tree from actual graph API first.
- [ ] Implement 3D city layout and interaction (districts, instanced buildings, selected edges, camera).
- [ ] Add source inspector, filters, search, reverse-impact visualization, graph export and accessible fallback.
- [ ] Use a sample fixture and a separate real user-approved repository; check empty and large-result states.
- **Gate:** A developer can navigate from a real imported file to its importer and inspect source by clicking a building; browser smoke test passes.

### Phase 4 — live updates and hardening

- [ ] Watch selected root safely, debounce, emit revisions, refresh graph and changed-file list; handle add/change/delete/rename.
- [ ] Test external text edit and Git status updates; handle non-Git and watch failures with manual rescan. Preserve selection and focus as appropriate.
- [ ] Add loopback security, cancellation, source preview bounds, subprocess failure handling, clean shutdown, benchmark fixture and measured results.
- **Gate:** Editing a fixture externally visibly updates the real 3D city; deletion removes its node/edges; no need to refresh page. Root-escape requests and forbidden files fail safely.

### Phase 5 — MVP release readiness

- [ ] Root commands for install, build, test, dev, scan and launch; document actual Windows PowerShell usage.
- [ ] Add screenshots/demo GIF or video generated from real functionality, README quickstart, architecture, limits and adapter contribution guide.
- [ ] Run clean install/build/test and benchmark. Record toolchain version, CPU/RAM, test repo sizes, scan timings and memory; mark untested OS support.
- [ ] Test a fresh clone locally with owner approval; no publishing automatically.
- **Gate:** Another developer can follow README and visualize their own repository with no account or API key. All MVP gates pass or exceptions are explicitly documented.

## 11. Test matrix / definition of done

| Condition | Required outcome |
| --- | --- |
| Repo with JS/TS, Blood, Python and unknown files | Valid file graph; clear per-language capability |
| TS imports './auth' with supported resolution | Directed edge to auth and reverse impact to importer |
| Cyclic imports | No infinite traversal or duplicate nodes |
| Alias, external dependency, nonliteral dynamic import | Resolve supported aliases; external/unresolved markers for others |
| Syntax error | Partial usable graph with real diagnostic |
| Windows spaces / Unicode / nested ignored paths | Safe normalized paths; correct ignored files |
| .env, private-key filename, symlink/junction outside root | Denied/skipped; zero leakage through preview/export |
| File changed, added, removed, renamed | Correct graph revision and UI update |
| Empty or non-Git project | Valid empty/basic view; no crashes |
| Large generated repo (1k and 10k files) | Bounded scan, progressive/clustered UI, benchmark recorded |
| Native engine missing, exit nonzero, malformed JSON | Visible error and cancellation; never silent fake data |
| Unauthorized/invalid Host, forged Origin, traversal request | Rejected; only indexed safe file IDs readable |
| Browser smoke test | Open graph, select building, inspect source, search, view impact, export |

Aim for responsive use on a typical development laptop. Initial benchmark targets (not claims): inventory under 3 seconds on 1,000 small source files on warm local SSD; changed-file-to-UI update under 2 seconds for a small fixture; smooth interaction near 1,000 visible instanced buildings on the owner's machine. Measure and report actual performance and adjust thresholds explicitly if needed. Assume cold caches, huge repos, or Windows antivirus can increase timings.

## 12. Future product roadmap

1. v0.2: Python and more language adapters, incremental index, git commit snapshots/time machine.
2. v0.3: Semantic relationships via LSP/compiler APIs, code health metrics with evidence, optional editor extension.
3. v0.4: Explicit integrations for Claude Code/Codex events (opt-in) to associate edits with agent sessions and show change sets before/after. Do not claim agents are identified by ordinary watch events.
4. v1.0: Native desktop packaging and wider OS support after validating toolchain; stronger scale/performance and plugin ecosystem.

Differentiation: local privacy, fast native graph engine, language-adapter architecture, actionable change impact and transparent AI-era codebase monitoring. 3D visuals alone are not the product.

## 13. Official references (verify against pinned version)

- Blood repository and pre-alpha notice: https://github.com/anomalyco/blood
- Blood official skill: https://github.com/anomalyco/blood/blob/dev/skills/blood/SKILL.md — use installed/pinned copy first, online dev docs may differ.
- Releases: https://github.com/anomalyco/blood/releases
- Windows bootstrap notes: https://github.com/anomalyco/blood/blob/dev/docs/windows-bootstrap.md
- Tree-sitter: https://tree-sitter.github.io/tree-sitter/
- Node Tree-sitter: https://tree-sitter.github.io/node-tree-sitter/
- TypeScript compiler API: https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API
- Three.js: https://threejs.org/docs/
- React Three Fiber: https://r3f.docs.pmnd.rs/

## 14. First prompt for Claude Code

> Read BLOODVERSE_PLAN.md completely. Inspect this directory and existing files. Follow the plan phase by phase, beginning with Phase 0 toolchain proof using the installed Blood 0.0.26. Implement a genuine Blood core and keep adapters/visualization separate. Maintain PROGRESS.md with commands, results, blockers and next actions. Do not hallucinate Blood APIs, substitute the engine silently, overwrite existing work or publish anything. Run and verify tests before marking a phase complete. Start implementing now, and only ask me when a real blocker or consequential decision requires my input.

