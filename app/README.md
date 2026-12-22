# MacSomeSpace app

A dark-mode disk space analyzer for macOS, in the spirit of TreeSize and SpaceSniffer: pick a folder, see its folders sorted by size on the left and a nested treemap on the right. Right-click any item (or use the header buttons) to open it in Finder, move it to the Trash or delete it permanently.

## Run

```bash
npm install
npm run dev        # development, with hot reload
npm run build && npm start   # production build
npm run typecheck
```

## Version

The version lives in `package.json` and shows on the right of the status bar and in the built app's Finder info. A git hook bumps it: every commit that changes the app (`src/`, `backend/`, `resources/`, the build files) raises the patch number, unless the version was already changed in that commit. For a new feature, run `npm version minor --no-git-tag-version` here first. To skip once: `SKIP_VERSION_BUMP=1 git commit …`. Turn the hook on in a fresh clone with `git config core.hooksPath .githooks`.

## Release a version

Pushing a version tag makes GitHub build the app for Apple silicon and draft a release (`.github/workflows/app.yml`):

1. In `CHANGELOG.md`, move the "Unreleased" notes under a `## X.Y.Z — date` heading. X.Y.Z is the version in `package.json`. If the same commit changes the app, the hook raises the number, so set the version first (see above).
2. Commit and push `main`.
3. Tag and push the tag: `git tag -a vX.Y.Z -m "MacSomeSpace X.Y.Z"`, then `git push origin vX.Y.Z`.
4. The workflow stops if the tag doesn't match `package.json` or the changelog has no section for it. Otherwise it creates a **draft** release with the zip and the notes. Check it on GitHub, then publish it.

For a test build without a release, run the "MacSomeSpace app" workflow by hand on GitHub → Actions and download the zip from the run.

## Build a standalone app

Double-click `build.command` at the top of the repository (or run `./build.command`). It writes `dist/MacSomeSpace.app`, which runs without Node or Python: the scanner is bundled as a self-contained binary built with PyInstaller (`Contents/Resources/scanner`). The build needs Node and Python 3.9+ and, the first time, internet access. It builds for this Mac's processor and signs the app ad hoc, which is enough to run it on this Mac; sharing it with other Macs would need a Developer ID signature and notarization. Intermediate files go to `app/build/`.

For development: Node 22.22+ and Python 3.9+ (standard library only). The app looks for Python at `/opt/homebrew/bin/python3`, `/usr/local/bin/python3`, then `/usr/bin/python3`; set `MSS_PYTHON` to use another one.

## Layout

- `backend/scanner.py` — the Python scanner. `python3 backend/scanner.py scan <folder>` prints JSON lines: progress four times a second, the tree found so far every 3 seconds (`--snapshot-every`), then the result tree. Sizes are allocated bytes on disk, hard links counted once; items under 1/20000 of the total are folded into one "N smaller items" entry per folder.
- `src/main/` — Electron main process: runs the scanner, folder picker, Open in Finder, Move to Trash and Delete Permanently (with a confirmation, only inside the scanned folder).
- `src/preload/` — the `window.api` bridge.
- `resources/` — the app icon (`icon.svg`, `icon.png`, `icon.icns`), drawn by `scripts/make-icon.cjs`; run `npm run icon` after changing its design.
- `scripts/make-screenshot.cjs` — takes the screenshot in the top-level README. It runs the real app on a made-up folder tree defined in the script; run `npm run screenshot` after changing the look.
- `src/renderer/` — React UI: `routes/Welcome.tsx`, `routes/Browse.tsx`, `components/TreeView.tsx` (virtualized tree), `components/Treemap.tsx` + `treemap-layout.ts` (canvas, nested squarified treemap).

## Using it

- Click a block in the treemap to select it in the tree; double-click a folder to zoom in; use the breadcrumbs to zoom out.
- Tree keys: arrows to move and open/close, Return to zoom the treemap, ⌘O to open in Finder, ⌘⌫ to move to the Trash, ⌥⌘⌫ to delete permanently.
- To scan protected folders (Mail, Messages, other users), give the app Full Disk Access in System Settings → Privacy & Security.
