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
- Only top-level declarations are listed. Uses between Blood files are not shown.

**Git and ignored files**
- `.gitignore` files in parent folders, `.git/info/exclude` and the global ignore file are not read.
- A file that is tracked and also ignored is left out.
- In a linked worktree, commits are noticed only after F5.

**Size**
- A scan stops at 10,000 files and says so. Files over 1 MB are shown but not read.
- At most 1,000 buildings and 400 arrows are drawn at once.
- The source panel shows the first 256 KB of a file. Its colours are worked out line by line, so text and
  comments that run over several lines can be coloured wrongly.
