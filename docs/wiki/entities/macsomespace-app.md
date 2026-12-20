---
title: "MacSomeSpace app"
type: entity
created: 2026-12-20
modified: 2026-12-20
schema_version: "1.4.0"
history:
  - "2026-12-20 17:53 Hlava Miroslav"
  - "2026-12-20 19:31 Hlava Miroslav"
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

**Standalone build.** `build.command` at the repository root makes `dist/MacSomeSpace.app` (about 270 MB, mostly Electron): it builds the UI, turns the scanner into a self-contained binary with PyInstaller (`Contents/Resources/scanner`, 16 MB), packages with @electron/packager and signs ad hoc. The packaged app runs that binary; development runs `backend/scanner.py` with the system Python. Builds for the building Mac's processor only; no Developer ID signing or notarization, so it's meant for this Mac (2026-12-20).

**Verified:** a scripted run of the built app scanned a test folder and ~/Repositories (12.0 GB, 167k files, 1.9 s), with tree and treemap selection in sync, zoom, the right-click menu, Show in Finder and delete (trash stubbed out). `npm run dev` was not run.

## History

- 2026-12-20 → 2026-12-20: runnable only from source with the system Python; now also as a standalone .app (build.command)
