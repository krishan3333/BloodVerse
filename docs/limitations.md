# Limits

**Platform**
- Tested on Windows 11 only. Linux and macOS are untested.
- Blood describes the Windows side of its `ui` library as experimental.
- Names and states are given to the system's accessibility layer, but no screen reader has been tried.
- A folder cannot be dropped on the window, because Blood's `ui` does not pass drops on. It can be dropped on `bloodverse.exe`.
- The programs are not signed. Windows may warn about them, and may be slow the first time they open new files.

**JavaScript and TypeScript**
- Only structural errors are reported: brackets, text, comments and templates that do not close. Other syntax
  errors and all type errors go unnoticed.
- `require` and `import()` are followed only when the path is plain text.
- Other packages, including packages of the same workspace, are shown as outside imports.
- Configuration that comes from installed packages is not read. `rootDirs` is not supported.
- Path names must match in upper and lower case.

**Blood**
- Files are linked through qualified names, and through plain names of the same namespace. A method called on a value, as in
  `cart.total()`, is not followed, because that needs types. It is listed as possible when only one type in reach has it.
- Code that the compiler makes, such as from `@derive`, is not seen, so names from it are listed as not found.
- Names that are always there, such as `Vec`, are not linked to the standard library.

**Python**
- Changes to `sys.path`, and modules that an installation adds, are not known. Modules are looked for beside the outermost
  package, then in each folder above it and in its `src`.

**Rust**
- `mod`, `use`, and paths that start with `crate`, `self` or `super` are followed. A path such as `shop::cart::total()`
  without a `use` is not.
- Code that macros make is not seen. A name that a macro may have made leads to the file of its module.
- `#[cfg]` is not worked out, so files for every system are linked. A path to a module with a file for each system leads to
  the first of them.

**Go**
- Build tags are not worked out. A name that is declared once for each system is listed as declared in several files.
- Methods and fields of values are not followed, because that needs types.

**Python, Rust and Go**
- Only structural errors are reported, as in JavaScript.

**Git and ignored files**
- `.gitignore` files in parent folders, `.git/info/exclude` and the global ignore file are not read.
- A file that is tracked and also ignored is left out.
- Folders named `build`, `dist`, `out`, `target` or `vendor` are taken for output and left out. Imports from them are listed
  as not found.
- In a linked worktree, commits are noticed only after F5.

**Size**
- A scan stops at 10,000 files and says so. Folders nearer to the top come first. Files over 1 MB are shown but not read.
- At most 1,000 buildings and 400 arrows are drawn at once.
- The source panel shows the first 256 KB of a file. Its colours are worked out line by line, so text and
  comments that run over several lines can be coloured wrongly.
