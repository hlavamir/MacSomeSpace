---
title: "Disk usage measurement"
type: concept
created: 2026-12-20
modified: 2026-12-20
schema_version: "1.4.0"
history:
  - "2026-12-20 17:53 Hlava Miroslav"
---

# Disk usage measurement

> How the [MacSomeSpace app](../entities/macsomespace-app.md) counts the space a folder takes.

- **Allocated size**, not file length: `st_blocks × 512` from `lstat`, matching `du` (checked byte for byte on two folders on 2026-12-20). Sparse files count small and tiny files count a whole block.
- **Hard links** count once (tracked by device + inode). APFS clones can't be told apart, so cloned files count in full each time.
- **Symlinks** are never followed; a link counts only its own few bytes.
- **Skipped below the scan root:** `/System/Volumes` (the data volume seen a second time), `/Volumes` (other disks), `/dev`, `/net`, `/home`. Picking one of them as the root still scans it.
- **Unreadable folders** (permissions, macOS privacy protection) are skipped and counted; the status bar shows how many.
- **Small items folded:** anything under 1/20000 of the scanned total, plus files beyond the 200 largest in a folder, goes into one "N smaller items" entry per folder. Totals stay exact; only the names are dropped.
- **Units** are decimal (1 GB = 10⁹ bytes), as in Finder.
