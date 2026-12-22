---
title: "MacSomeSpace app"
type: entity
created: 2026-12-20
modified: 2026-12-22
schema_version: "1.4.0"
history:
  - "2026-12-20 17:53 Hlava Miroslav"
  - "2026-12-20 19:31 Hlava Miroslav"
  - "2026-12-20 19:53 Hlava Miroslav"
  - "2026-12-21 10:40 Hlava Miroslav"
  - "2026-12-21 10:52 Hlava Miroslav"
  - "2026-12-21 11:08 Hlava Miroslav"
  - "2026-12-21 12:10 Hlava Miroslav"
  - "2026-12-21 12:40 Hlava Miroslav"
  - "2026-12-22 09:57 Hlava Miroslav"
  - "2026-12-22 10:06 Hlava Miroslav"
  - "2026-12-22 10:20 Hlava Miroslav"
  - "2026-12-22 11:05 Hlava Miroslav"
  - "2026-12-22 11:30 Hlava Miroslav"
---

# MacSomeSpace app

> The project's desktop app: a dark-mode macOS disk space analyzer (TreeSize / SpaceSniffer style), in `app/`.

**What it does.** A header bar with a folder picker; below it a folder tree sorted by size (left) and a nested treemap where big items are big boxes, stacked level by level (right). The only actions on an item are **Open in Finder** and **Delete**, from the header buttons or a right-click menu.

**Stack.** Electron + electron-vite + Vite + React + React Router (hash routes `/` welcome and `/browse`, treemap zoom in the `focus` search parameter) + TypeScript for the UI; a Python 3 standard-library scanner, `app/backend/scanner.py`, as the backend. Electron's main process starts one scanner process per scan and reads its JSON-lines output (progress, then the result tree); Cancel kills the process.

**Decisions (2026-12-20):**
- Delete moves the item to the macOS **Trash** (Electron `shell.trashItem`) after a native confirmation, so it can be undone. The main process refuses any path outside the scanned folder, and the scanned folder itself.
- After a delete the UI removes the item and shrinks its parents' totals in place, with no rescan.
- How sizes are measured: [Disk usage measurement](../concepts/disk-usage-measurement.md).
- Treemap drawn on a canvas (squarified layout, `app/src/renderer/src/treemap-layout.ts`); the tree list is virtualized, so large folders stay fast.
- Treemap look: flat tiles with slightly rounded corners and 2 px gaps, no borders. Each top-level item of the zoomed folder gets its own hue, and everything inside it uses tints of that hue. Files are drawn in the muted tone of the folder frames, so only folders are colored (2026-12-21); bright files filled their whole box and looked bigger than folders of the same size, which lose space to their frame and name strip. Three palettes (Aurora, Ember, Slate; `palettes.ts`, OKLCH colors) are picked with a switcher in the treemap's top bar; the choice is kept in `localStorage`. Ember is the default when nothing has been picked (`DEFAULT_PALETTE`, since 2026-12-21; was Aurora).
- No flicker on resize: the treemap redraws inside its ResizeObserver callback (`flushSync`) before the browser paints, and the canvas always fills its pane. Checked: 20 of 20 resize frames in sync, about 8 ms per redraw on ~/Repositories.

**Live results while scanning (2026-12-21).** The scanner sends the tree found so far after about 1 s and then every 3 s; the UI shows it straight away and keeps the selection, the zoom and the open folders (all kept by path) from one snapshot to the next.

**Progress bar (2026-12-22, from user feedback).** A 3 px bar under the header, with "about N%" in the status bar. When the folder was scanned before, it's files found against that earlier count: from the tree on screen, or from the last 40 scanned folders kept in `localStorage`. On a first scan it's the scanner's estimate: items found, against items found plus 100 for each folder still waiting, but never more than the volume has left (`statvfs` gives its number of files). It never goes down. On a first home-folder scan it showed 4, 28, 53, 61, 69 and 96% at 10, 25, 50, 75, 90 and 98% of the time. The 100 was picked by replaying scans of five folders on one Mac (33 k to 4.1 M files); on small folders the bar can jump from about half to done.

**Open and Delete (2026-12-22, from user feedback).** Both work during a scan; the main process accepts paths in the folder being scanned as well as the last finished one. What was deleted mid-scan is taken out of later snapshots and the result, and the confirmation says the size may still grow. Delete stays off for the scanned folder itself (which is selected after every scan) and for "N smaller items"; a tooltip says why. Open on "N smaller items" opens their folder. Checked with stand-ins for Trash and Finder, including a snapshot arriving while the confirmation was open, and a cancelled rescan.

Files found track elapsed time closely; bytes found don't (97% half-way through a 574 GB, 4.1 M-file home scan). Snapshots make a scan about 6% slower.

A scanner fix from the same test: a read error partway through listing a folder (a stale Google Drive handle) used to kill one of the 8 worker threads. Enough of those and the scan would hang. Now the folder keeps what was read and counts as unreadable.

**Delete Permanently (2026-12-22, Miro's request).** Many network shares, such as his QNAP's, have no Trash, so macOS refuses to move things there. The Delete button became Move to Trash, and Delete Permanently (⌥⌘⌫) sits next to it; a failed move to the Trash offers it too. It removes links without following them, and refuses anything that holds the home folder or a connected disk or share. Tested on throwaway folders with a made-up "no Trash" error, not on the NAS itself.

**Version (2026-12-21).** Versions follow semver and started at 1.0.4 (Miro's choice). The version is in `app/package.json`; the status bar shows it on the right, and the packager puts it in the .app's Info.plist. A pre-commit hook (`.githooks/pre-commit`, turned on with `git config core.hooksPath .githooks`) bumps the patch number on any commit that changes the app and doesn't already change the version. A feature gets a minor bump by hand first (`npm version minor --no-git-tag-version`). Wiki-only commits and merges aren't bumped, and `SKIP_VERSION_BUMP=1` skips one commit. The hook refuses when package.json has unstaged edits.

**README and screenshot (2026-12-22).** The top-level `README.md` is the GitHub front page. Its picture, `.github/screenshot.png`, comes from `npm run screenshot` in `app/`: the real app, given a made-up home folder (`/Users/sam`, 248 GB) by a stand-in scanner through `MSS_PYTHON`. The window buttons and rounded corners are drawn on afterwards. Building needs Node 22.22+ (react-router's requirement; the app README used to say 20+).

**License and releases (2026-12-22).** MIT licensed, like Miro's PitchControl, whose release setup this copies, for Mac only. Pushing a tag `vX.Y.Z` runs `.github/workflows/app.yml`: it checks that the tag matches `app/package.json` and that `CHANGELOG.md` has a section for it, builds on `macos-15` (Apple silicon), and drafts a GitHub release with the zip. Miro publishes drafts by hand. The workflow uses setup-python's Python, because Homebrew's makes the bundled scanner need the building Mac's macOS version (26 on this Mac, while the app promises 13); `.github/check-min-macos.sh` guards that. Steps: `app/README.md` → "Release a version". First run: v1.0.5 on 2026-12-22, about a minute, 129 MB zip, all 42 scanner binaries run on macOS 13; the downloaded app itself wasn't opened.

**Standalone build.** `build.command` at the repository root makes `dist/MacSomeSpace.app` (about 270 MB, mostly Electron): it builds the UI, turns the scanner into a self-contained binary with PyInstaller (`Contents/Resources/scanner`, 16 MB), packages with @electron/packager and signs ad hoc. The packaged app runs that binary; development runs `backend/scanner.py` with the system Python. Builds for the building Mac's processor only; no Developer ID signing or notarization, so it's meant for this Mac (2026-12-20).

**Icon (2026-12-21).** A small treemap in Aurora colours on a dark rounded square: one opened folder with its children on the left, four top-level items on the right. The source is `app/scripts/make-icon.cjs`; `npm run icon` redraws it with Electron and writes `app/resources/icon.svg`, `icon.png` (the Dock icon in development) and `icon.icns` (passed to the packager by `build.command`). No Icon Composer `.icon` file yet, so macOS's Liquid Glass treatment isn't used. Checked: the built app's bundle icon is this `.icns`, it still reads at 32 px, and the icon sources stay out of the app archive. The development Dock icon wasn't checked.

**Verified:** a scripted run of the built app scanned a test folder and ~/Repositories (12.0 GB, 167k files, 1.9 s), with tree and treemap selection in sync, zoom, the right-click menu, Show in Finder and delete (trash stubbed out). `npm run dev` was not run.

## History

- 2026-12-20 → 2026-12-20: treemap drawn Windows-98 style (1 px black borders, rainbow colors by depth); now flat, rounded, one hue per top-level item
- 2026-12-21 → 2026-12-22: Open and Delete off during a scan, and a sweeping line instead of progress on first scans; now both work mid-scan and the bar always shows an estimate
- 2026-12-20 → 2026-12-21: results shown only when the scan finished, with a spinner page meanwhile; now live, refreshed every 3 s
- 2026-12-20 → 2026-12-21: files drawn in bright palette colors; now in the folder frames' muted tone
- 2026-12-20 → 2026-12-20: runnable only from source with the system Python; now also as a standalone .app (build.command)
