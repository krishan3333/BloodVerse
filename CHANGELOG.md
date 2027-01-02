# Changelog

## 0.3.0 (not published yet)

The first version to download. It needs no Blood and no development tools.

### Added

- **Python, Rust, Go and Blood** now have an outline, imports and impact, like JavaScript and TypeScript. They follow packages,
  crates, modules and workspaces.
- **Only proven links are drawn.** Names that are missing, declared in several files or only possible are listed apart as
  "Not confirmed", and never count as an impact.
- **Circles of imports** are found and shown in the inspector, and by `bloodverse-cli.exe cycles FOLDER`.
- A portable ZIP for Windows, with a SHA-256 sum. GitHub builds it and tries it in a Windows without development tools.
- A crimson and black look, with a logo.

### Faster

- A folder that was scanned before is read again in about half the time: 0.10 instead of 0.22 seconds for 10,000 files, and
  0.32 instead of 0.59 seconds for Django. A first scan takes about as long as before.
- Saving a file updates only that file, without a scan.
- The camera moves more smoothly close up: 21 instead of 28 milliseconds for each picture on integrated graphics.

### Changed

- BloodVerse is now written in Blood only. The web version with its server is gone.
