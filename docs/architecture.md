# Architecture

Two Blood packages in one workspace:

- `engine/` (package `bloodverse`) is the core. It knows nothing about windows.
- `app/` is the window (`app.main`), the command line (`app.cli.main`) and the benchmark (`app.bench.main`).

```text
folder ──> scan ──> readers ──> linkers ──> graph ──> model ──> layout ──> mesh ──> window
             └────> git ─────────────────────┘
```

## Core

| File | Does |
| --- | --- |
| `scan.blood` | Lists the folders level by level and reads the files, both in parallel, with ignore rules and limits. Unchanged files are not read again |
| `policy.blood` | Which folders are left out, which names look secret, which paths are safe |
| `languages/readers.blood` | The list of languages that are read, and the types that every reader and linker share |
| `languages/lexer.blood` | The lexer that Blood, Rust, Go and Python share |
| `languages/javascript_lexer.blood`, `javascript.blood` | Read JavaScript and TypeScript: tokens, outline, imports |
| `languages/blood.blood` | Reads Blood declarations, the names a file mentions, and both kinds of manifest. The compiler is never run on an opened folder |
| `languages/blood_links.blood` | Finds the file that declares a Blood name, through packages, `deps` and workspaces |
| `languages/python.blood`, `python_links.blood` | Read Python by its indentation, and find the file of a module |
| `languages/rust.blood`, `rust_links.blood` | Read Rust items and paths, and follow them through the modules of a crate, `Cargo.toml` and workspaces |
| `languages/go.blood`, `go_links.blood` | Read Go declarations and the names they use, and find the files that declare them, through `go.mod` and `go.work` |
| `languages/javascript_links.blood` | Turns an import into a file: relative paths, `tsconfig` and `jsconfig` (`extends`, `references`, `baseUrl`, `paths`), and the `imports`, `exports` and entry fields of `package.json` |
| `git.blood` | Runs `git status` safely and reads the answer |
| `graph.blood`, `protocol.blood` | Build the graph and define its JSON form |
| `model.blood` | The graph with lookups, what a file reaches through its importers, and circles of imports |
| `layout.blood` | Places folders as nested blocks that never overlap |
| `camera.blood` | Perspective, picking and drawing order |
| `project.blood` | One open folder: `refresh` scans again and says what changed, and `update` reads only the files that were edited |

## Window

| File | Does |
| --- | --- |
| `worker.blood` | A background task that scans, watches and reads source, so the window never waits |
| `state.blood` | What is shown and how each message changes it. It touches no files, so tests can drive it |
| `mesh.blood` | The city as triangles: black buildings with crimson edges and roofs in the colour of the language, lit towers, cables and their glow. Glow is made of triangles that fade to nothing |
| `motion.blood` | The opening animation |
| `theme.blood` | Every colour that carries a meaning, in one place |
| `icons.blood` | The logo and the icons on buttons, as triangles |
| `view.blood`, `highlight.blood` | Draw the window |
| `main.blood` | Joins them, and opens the system dialogs |

The worker and the window talk over two channels. Blood forbids reading environment variables in a background
task, so they are read once at the start and passed on.

## Colours

Red is the brand, so it never means trouble. Each meaning has a colour of its own, and Git signs have a shape as well.

| Colour | Constant | Means |
| --- | --- | --- |
| `#080809`, `#151518` | `SKY`, `PANEL` | The ground and the panels |
| `#E52A3C` | `CRIMSON` | The brand: outlines, the main button, what is chosen |
| `#FF5261` | `EMBER`, `INCOMING` | Highlights, and the files that import the selected one |
| `#46CCFF` | `ACCENT` | What the selected file imports |
| `#3FDC97` ▲ | `GREEN` | Added or untracked |
| `#FFBF47` ● | `AMBER` | Modified or renamed |
| `#FF6AD5` ◆ | `FAULT` | Broken code, or a Git conflict |

A test keeps them apart. The logo is in `docs/images/logo.svg`, `app/assets/bloodverse.ico` and `icons.blood`. Change all
three together.

## Decisions worth knowing

**No depth buffer.** Blood's `ui` draws triangles in the order given. Rows of blocks are always separated by
straight gaps, so `paint_order` can sort them exactly, from any side, without comparing pairs.

**At most 1,000 buildings.** Past that, deeper folders become one grey block each. Every file still has a
building that stands for it, and stays in the list and the search.

**Commits.** `.git` is not watched. The worker looks at three of its files about once a second instead.

**Confirmed or not.** Only a link that the text proves becomes an edge, with a cable and a part in the impact. Everything
else is a `looseImports` entry with one of these outcomes:

| Outcome | Means |
| --- | --- |
| `external` | Something outside the opened folder |
| `unresolved` | It should be here, but nothing declares it |
| `ambiguous` | Several files declare it, such as one for each system |
| `possible` | A method called on a value. One type in reach has such a method, but the type of the value is not known |
| `nonliteral` | The path is worked out while the program runs |

## Adding a language

1. Name its extensions in `language.blood`, and give it a colour and label in `app/src/theme.blood`.
2. Write a reader in `languages/`. It returns `Parsed`, sees one file, and must survive any bytes. `lex_source` may already
   have the tokens you need.
3. If it has imports, write a linker beside it. It is built once from all files of a scan, and turns each import into an
   `ImportFact`. Say `resolved` only when the text proves it.
4. Name both in the functions of `languages/readers.blood`, and write in `limits_of` what is not read.
5. Add tests: a typical project, broken code, and random bytes.
