# Contributing to BloodVerse

Thank you for helping. Bug reports, fixes, new languages and better documentation are all welcome.

## Report a bug

Look through the [open issues](https://github.com/krishan3333/BloodVerse/issues) and the
[known limits](docs/limitations.md) first. If it is new, open an issue with:

- what you did, what you expected and what happened
- your Windows version and the output of `blood --version`
- a small example file, if one file causes it

Please do not post private source code. If the bug could expose someone's files or run code from an opened folder, open
an issue that says only that you found a security problem, without the details, so that we can agree on how to share them.

## Send a change

For anything large, open an issue first, so that you do not spend time on something that will not fit.

1. Fork the repository and clone your fork. [Toolchain](docs/toolchain.md) lists what you need to install.
2. Make a branch: `git switch -c fix-import-paths`.
3. Build and run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File build.ps1
   bin\bloodverse.exe "C:\path\to\project"
   ```

4. Make the change, and add a test that fails without it.
5. Run lint and all tests. Every line must start with `ok`:

   ```powershell
   powershell -ExecutionPolicy Bypass -File test.ps1
   ```

6. Commit, push to your fork and open a pull request against `main`. Add a picture if the window looks different.

Keep each pull request to one subject. Start commit messages with `feat:`, `fix:`, `docs:` or `test:`, for example
`fix: follow index files in aliased folders`.

## Where things are

| Folder | Holds |
| --- | --- |
| `engine/` | The core: scanning, reading code, imports, Git, layout and camera |
| `app/` | The window, the command line and the benchmark |
| `fixtures/mixed-repo/` | A small project the tests scan. `src/broken.ts` is broken on purpose |
| `docs/` | How it works, its limits and the tools |

[Architecture](docs/architecture.md) explains each file, and how to add a language.

## How a release is made

1. Set the version in `app/package.blood`, `engine/package.blood` and `engine/src/protocol.blood`.
2. Write `CHANGELOG.md` and `docs/releases/vVERSION.md`.
3. Pack and try it:

   ```powershell
   powershell -ExecutionPolicy Bypass -File build.ps1
   powershell -ExecutionPolicy Bypass -File package.ps1
   powershell -ExecutionPolicy Bypass -File verify-package.ps1 dist\BloodVerse-VERSION-windows-x64.zip
   ```

4. The maintainer pushes the tag `vVERSION`. GitHub builds the ZIP, tries it in a Windows without development tools, and makes a
   **draft** release. Nobody sees it until the maintainer publishes it.

## Rules for the code

- Write it in Blood. Other languages are used only for the PowerShell scripts that build, test and pack it, and for the GitHub workflows.
- Use Blood 0.0.26, and check names with `blood show --docs NAME`.
- Treat every opened folder as untrusted. Never run anything from it, write to it, follow links out of it, or show files
  that look like secrets.
- Do not add network access, accounts or tracking.
- Show only what was really found. An import that cannot be followed is reported, never guessed.
- If the speed could change, compare `bin\bloodverse-bench.exe 10000` before and after. `build.ps1 -All` builds it. [Performance](docs/performance.md)
  has the last results.

## License

BloodVerse uses the [MIT license](LICENSE). By sending a change, you agree that it is shared under the same license.
