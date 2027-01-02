# Performance

Measured on 2027-01-03 with Windows 11, an Intel Core i9-13980HX, 32 GB of memory and an NVMe drive. "Before" is the program
without the changes listed below. Each number is the middle of nine tries, and both programs were run in turn, twice. The
two values are the results of the two runs.

Your numbers will differ. The first time Windows sees new files, its virus scanner looks at each one, and a first scan can
take many times longer: 11 seconds were seen once for 10,000 files.

## Scanning

Made-up TypeScript projects, in which files import each other:

| | 1,000 files | 5,000 files | 10,000 files |
| --- | --- | --- | --- |
| First scan, before | 72, 91 ms | 140, 133 ms | 233, 209 ms |
| First scan | 52, 71 ms | 110, 136 ms | 228, 221 ms |
| Scan with nothing changed, before | 68, 88 ms | 113, 135 ms | 217, 214 ms |
| Scan with nothing changed | 46, 61 ms | 67, 80 ms | 96, 106 ms |
| One file edited, before | 73, 97 ms | 127, 162 ms | 260, 255 ms |
| One file edited | 50, 51 ms | 62, 65 ms | 83, 83 ms |
| Index and layout | 1 ms | 4 to 6 ms | 13 ms |

Real projects:

| | Django, 7,061 files in 3,291 folders | GitHub CLI, 1,722 files |
| --- | --- | --- |
| First scan, before | 595, 651 ms | 224, 268 ms |
| First scan | 651, 607 ms | 239, 247 ms |
| Scan with nothing changed, before | 586, 590 ms | 219, 237 ms |
| Scan with nothing changed | 328, 321 ms | 178, 151 ms |

- The first scan is about as fast as before. Reading and analysing the files takes most of it.
- What is left of the later scans is mostly Git: `git status` alone takes about 250 ms in both real projects.
- The window waits 400 ms after the last change before it looks, so that many changes become one update. That is not
  part of the numbers.

## Drawing

Preparing one picture on the processor, for a window of 1,000 buildings:

| | 1,000 files | 10,000 files | Django |
| --- | --- | --- | --- |
| Whole city | 1.6 ms | 1.3 ms | 1.3 ms |
| All imports shown | 2.5 ms | 2.4 ms | 2.1 ms |
| A busy file selected | 0.5 ms | 0.7 ms | 1.2 ms |
| Close up | 0.2 ms | 0.2 ms | 0.3 ms |

The time from one picture to the next in the real window, while the camera turns. This is the middle of 300 pictures in
each of three runs, on a 144 Hz screen with the graphics of the processor:

| | Before | Now |
| --- | --- | --- |
| Whole city | 20.9, 21.9, 27.7 ms | 22.3, 21.7, 20.9 ms |
| Close up | 27.8, 27.7, 27.8 ms | 20.9, 21.9, 21.1 ms |

Pictures wait for the screen, so these times move in steps of 6.9 ms. An empty window of the same size takes 13.9 ms. The
whole city did not get faster.

## Memory

| | 1,000 files | 5,000 files | 10,000 files |
| --- | --- | --- | --- |
| Memory in use | 218 MB | 227 MB | 247 MB |
| One processor core, when idle | 0.8% | 0.3% | 0.3% |

## What makes it fast

- **Folders are listed at the same time**, one level after another.
- **Files are not read again** when their size, times and identity are the same. A file that changed in the three seconds
  before it was read is read once more. F5 reads everything.
- **Edits of known files need no scan.** Only those files are read, and Git is asked only about them. New, removed and
  renamed files, and changes to `.gitignore`, lead to a scan. A test compares both ways after 13 kinds of change.
- **Files are linked at the same time**, and their outlines are moved into the graph, not copied.
- **Long slanted lines are drawn in pieces**, and folders outside the view are left out. Blood's `ui` paints the whole
  rectangle around each triangle, so one long thin line used to cost as much as the whole view.

## Measure it yourself

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1 -All
bin\bloodverse-bench.exe 10000        # a made-up project of 10,000 files, in fixtures\large-generated
bin\bloodverse-bench.exe C:\my\code   # your own folder, which is only read
```
