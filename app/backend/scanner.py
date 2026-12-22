#!/usr/bin/env python3
"""MacSomeSpace disk scanner.

Walks a folder and reports how much disk space everything in it takes.
Standard library only, Python 3.9+.

Usage:
    scanner.py scan <path> [--min-fraction F] [--threads N] [--snapshot-every S]

Writes JSON lines to stdout:
    {"type": "progress", "files": n, "dirs": n, "bytes": n, "share": f, "current": "<path>"}
    {"type": "partial", "tree": <node>, "stats": {...}}   while scanning, every S seconds
    {"type": "result", "tree": <node>, "stats": {...}}
    {"type": "error", "message": "..."}

"share" estimates how much of the scan is done (0-0.99, never goes down).
A "partial" tree is what has been found so far, in the same shape as the result.

A node is {"name", "size", "kind": "dir"|"file"|"rest", "files", "dirs", "children"?}.
Sizes are allocated bytes on disk (st_blocks * 512), hard links counted once.
Items smaller than root size * min-fraction are folded into one "rest" node per
folder, so the result stays small enough to send to the UI.
"""

import argparse
import heapq
import json
import os
import queue
import stat
import sys
import threading
import time

# Never descend into these when they are below the scan root: other volumes,
# the APFS data volume seen a second time through /System/Volumes, device nodes
# and automounts.
SKIP_PATHS = {"/System/Volumes", "/Volumes", "/dev", "/net", "/home"}

# How many of the largest files each folder remembers by name; smaller ones
# only add to the folder's total.
KEEP_FILES = 200


# For the progress estimate: how many items to expect behind each folder that is
# still waiting. Picked by replaying scans of a 4 M-file home folder and of folders
# with 30 k to 3.5 M files; 100 was closest to the time actually left.
ITEMS_PER_WAITING_FOLDER = 100


def items_on_volume(path):
    """How many files and folders the volume holds, or None if it doesn't say."""
    try:
        v = os.statvfs(path)
    except OSError:
        return None
    used = v.f_files - v.f_ffree
    return used if used > 0 else None


class Dir:
    __slots__ = (
        "name", "path", "own_size", "own_files", "size", "files", "dirs",
        "subdirs", "top_files", "errors",
    )

    def __init__(self, name, path):
        self.name = name
        self.path = path
        self.own_size = 0      # files directly in this folder
        self.own_files = 0     # number of files directly in this folder
        self.size = 0          # whole subtree, set by finalize()
        self.files = 0         # files in the whole subtree, set by finalize()
        self.dirs = 0          # folders in the whole subtree, set by finalize()
        self.subdirs = []
        self.top_files = []    # min-heap of (size, name)
        self.errors = 0


class Scanner:
    def __init__(self, root, threads, min_fraction=1 / 20000, snapshot_every=3.0):
        self.root_path = os.path.abspath(root)
        self.threads = threads
        self.min_fraction = min_fraction
        self.snapshot_every = snapshot_every
        self.started = time.time()
        self.root = None
        self.volume_items = items_on_volume(self.root_path)
        self.share = 0.0
        self.queue = queue.Queue()
        self.lock = threading.Lock()
        self.seen_inodes = set()
        self.file_count = 0
        self.dir_count = 0
        self.byte_count = 0
        self.error_count = 0
        self.current = self.root_path
        self.done = threading.Event()

    def run(self):
        root = Dir(self.root_path, self.root_path)
        self.root = root
        self.queue.put(root)
        workers = [threading.Thread(target=self._worker, daemon=True) for _ in range(self.threads)]
        for w in workers:
            w.start()
        reporter = threading.Thread(target=self._report, daemon=True)
        reporter.start()
        self.queue.join()
        self.done.set()
        for _ in workers:
            self.queue.put(None)
        for w in workers:
            w.join()
        reporter.join()
        finalize(root)
        return root

    def _worker(self):
        while True:
            d = self.queue.get()
            if d is None:
                self.queue.task_done()
                return
            try:
                self._scan_dir(d)
            finally:
                self.queue.task_done()

    def _scan_dir(self, d):
        files = 0
        size = 0
        try:
            it = os.scandir(d.path)
        except OSError:
            d.errors += 1
            with self.lock:
                self.error_count += 1
            return
        found = []
        with it:
            while True:
                # Reading the next entry can fail too (e.g. a cloud-storage folder
                # that went away); keep what was read so far.
                try:
                    entry = next(it, None)
                except OSError:
                    d.errors += 1
                    break
                if entry is None:
                    break
                try:
                    st = entry.stat(follow_symlinks=False)
                except OSError:
                    d.errors += 1
                    continue
                if stat.S_ISDIR(st.st_mode):
                    if entry.path in SKIP_PATHS:
                        continue
                    found.append(Dir(entry.name, entry.path))
                    continue
                blocks = getattr(st, "st_blocks", None)
                fsize = blocks * 512 if blocks is not None else st.st_size
                if st.st_nlink > 1:
                    key = (st.st_dev, st.st_ino)
                    with self.lock:
                        if key in self.seen_inodes:
                            fsize = 0
                        else:
                            self.seen_inodes.add(key)
                files += 1
                size += fsize
                d.own_size += fsize
                d.own_files += 1
                if len(d.top_files) < KEEP_FILES:
                    heapq.heappush(d.top_files, (fsize, entry.name))
                elif fsize > d.top_files[0][0]:
                    heapq.heapreplace(d.top_files, (fsize, entry.name))
        # Subfolders join the tree once this folder is fully listed.
        for child in found:
            d.subdirs.append(child)
            self.queue.put(child)
        with self.lock:
            self.file_count += files
            self.dir_count += 1
            self.byte_count += size
            self.error_count += d.errors
            self.current = d.path

    def _estimate_share(self):
        """Roughly how much of the scan is done. The total isn't known in advance, so
        this counts on ITEMS_PER_WAITING_FOLDER more items for each waiting folder,
        but never on more than the volume has left."""
        found = self.file_count + self.dir_count
        left = (self.queue.qsize() + 1) * ITEMS_PER_WAITING_FOLDER
        if self.volume_items is not None:
            left = min(left, max(self.volume_items - found, 0))
        if found:
            self.share = max(self.share, min(found / (found + left), 0.99))
        return round(self.share, 4)

    def stats(self, size):
        return {
            "files": self.file_count,
            "dirs": self.dir_count,
            "bytes": size,
            "errors": self.error_count,
            "seconds": round(time.time() - self.started, 2),
        }

    def _report(self):
        # The first snapshot comes sooner, so something shows up right away.
        next_snapshot = time.time() + min(1.0, self.snapshot_every)
        while not self.done.wait(0.25):
            with self.lock:
                msg = {
                    "type": "progress",
                    "files": self.file_count,
                    "dirs": self.dir_count,
                    "bytes": self.byte_count,
                    "share": self._estimate_share(),
                    "current": self.current,
                }
            emit(msg)
            if self.snapshot_every > 0 and time.time() >= next_snapshot:
                # Workers keep going meanwhile; the tree is read as it is now.
                finalize(self.root)
                tree = export(self.root, self.min_fraction)
                emit({"type": "partial", "tree": tree, "stats": self.stats(self.root.size)})
                next_snapshot = time.time() + self.snapshot_every


def finalize(root):
    """Fill in subtree size, file and folder counts, bottom-up, without recursion.

    Safe to run again, and while the scan is still adding to the tree: it only
    reads the own_* fields and each folder's list of subfolders as they are now.
    """
    order = []
    kids = {}
    stack = [root]
    while stack:
        d = stack.pop()
        order.append(d)
        sub = kids[id(d)] = list(d.subdirs)
        stack.extend(sub)
    for d in reversed(order):
        sub = kids[id(d)]
        d.size = d.own_size + sum(c.size for c in sub)
        d.files = d.own_files + sum(c.files for c in sub)
        d.dirs = len(sub) + sum(c.dirs for c in sub)


def export(root, min_fraction):
    """Turn the Dir tree into plain dicts, folding small items into 'rest' nodes."""
    threshold = max(1, int(root.size * min_fraction))

    def node_for(d):
        return {"name": d.name, "size": d.size, "kind": "dir", "files": d.files, "dirs": d.dirs, "children": []}

    out_root = node_for(d=root)
    stack = [(root, out_root)]
    while stack:
        d, out = stack.pop()
        rest_size = 0
        rest_count = 0
        for c in list(d.subdirs):
            if c.size >= threshold:
                child = node_for(c)
                out["children"].append(child)
                stack.append((c, child))
            else:
                rest_size += c.size
                rest_count += 1
        top_files = list(d.top_files)
        for fsize, fname in top_files:
            if fsize >= threshold:
                out["children"].append({"name": fname, "size": fsize, "kind": "file", "files": 1, "dirs": 0})
            else:
                rest_size += fsize
                rest_count += 1
        # Files that never made it into top_files.
        unnamed_files = max(0, d.own_size - sum(s for s, _ in top_files))
        unnamed_count = max(0, d.own_files - len(top_files))
        rest_size += unnamed_files
        rest_count += unnamed_count
        if rest_count and rest_size > 0:
            out["children"].append({
                "name": "%d smaller item%s" % (rest_count, "" if rest_count == 1 else "s"),
                "size": rest_size, "kind": "rest", "files": rest_count, "dirs": 0,
            })
        out["children"].sort(key=lambda n: n["size"], reverse=True)
    return out_root


_emit_lock = threading.Lock()


def emit(msg):
    line = json.dumps(msg, ensure_ascii=False, separators=(",", ":"))
    with _emit_lock:
        sys.stdout.write(line + "\n")
        sys.stdout.flush()


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_scan = sub.add_parser("scan", help="scan a folder")
    p_scan.add_argument("path")
    p_scan.add_argument("--min-fraction", type=float, default=1 / 20000)
    p_scan.add_argument("--threads", type=int, default=8)
    p_scan.add_argument("--snapshot-every", type=float, default=3.0,
                        help="seconds between partial results; 0 for none")
    args = parser.parse_args(argv)

    if args.cmd == "scan":
        path = os.path.abspath(os.path.expanduser(args.path))
        if not os.path.isdir(path):
            emit({"type": "error", "message": "Not a folder: %s" % path})
            return 1
        scanner = Scanner(path, max(1, args.threads), args.min_fraction, args.snapshot_every)
        root = scanner.run()
        tree = export(root, args.min_fraction)
        emit({"type": "result", "tree": tree, "stats": scanner.stats(root.size)})
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        sys.exit(130)
    except BrokenPipeError:
        sys.exit(0)
