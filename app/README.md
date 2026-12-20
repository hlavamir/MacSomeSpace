# MacSomeSpace app

A dark-mode disk space analyzer for macOS, in the spirit of TreeSize and SpaceSniffer: pick a folder, see its folders sorted by size on the left and a nested treemap on the right. Right-click any item (or use the header buttons) to open it in Finder or move it to the Trash.

## Run

```bash
npm install
npm run dev        # development, with hot reload
npm run build && npm start   # production build
npm run typecheck
```

Needs Node 20+ and Python 3.9+ (standard library only). The app looks for Python at `/opt/homebrew/bin/python3`, `/usr/local/bin/python3`, then `/usr/bin/python3`; set `MSS_PYTHON` to use another one.

## Layout

- `backend/scanner.py` — the Python scanner. `python3 backend/scanner.py scan <folder>` prints JSON lines (progress, then the result tree). Sizes are allocated bytes on disk, hard links counted once; items under 1/20000 of the total are folded into one "N smaller items" entry per folder.
- `src/main/` — Electron main process: runs the scanner, folder picker, Open in Finder, Move to Trash (with a confirmation, only inside the scanned folder).
- `src/preload/` — the `window.api` bridge.
- `src/renderer/` — React UI: `routes/Welcome.tsx`, `routes/Browse.tsx`, `components/TreeView.tsx` (virtualized tree), `components/Treemap.tsx` + `treemap-layout.ts` (canvas, nested squarified treemap).

## Using it

- Click a block in the treemap to select it in the tree; double-click a folder to zoom in; use the breadcrumbs to zoom out.
- Tree keys: arrows to move and open/close, Return to zoom the treemap, ⌘O to open in Finder, ⌘⌫ to delete.
- To scan protected folders (Mail, Messages, other users), give the app Full Disk Access in System Settings → Privacy & Security.
