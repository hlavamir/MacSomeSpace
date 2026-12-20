#!/usr/bin/env python3
"""MacSomeSpace disk scanner.

Walks a folder and reports how much disk space everything in it takes.
Standard library only, Python 3.9+.

Usage:
    scanner.py scan <path> [--min-fraction F] [--threads N]

Writes JSON lines to stdout:
    {"type": "progress", "files": n, "dirs": n, "bytes": n, "current": "<path>"}
    {"type": "result", "tree": <node>, "stats": {...}}
    {"type": "error", "message": "..."}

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


class Dir:
    __slots__ = (
        "name", "path", "own_size", "size", "files", "dirs", "subdirs",
        "top_files", "errors",
    )

    def __init__(self, name, path):
        self.name = name
        self.path = path
        self.own_size = 0      # files directly in this folder
        self.size = 0          # whole subtree, set by finalize()
        self.files = 0         # files in the whole subtree, set by finalize()
        self.dirs = 0          # folders in the whole subtree, set by finalize()
        self.subdirs = []
        self.top_files = []    # min-heap of (size, name)
        self.errors = 0


class Scanner:
    def __init__(self, root, threads):
        self.root_path = os.path.abspath(root)
        self.threads = threads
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
        dirs = 0
        size = 0
        try:
            it = os.scandir(d.path)
        except OSError:
            d.errors += 1
            with self.lock:
                self.error_count += 1
            return
        with it:
            for entry in it:
                try:
                    st = entry.stat(follow_symlinks=False)
                except OSError:
                    d.errors += 1
                    continue
                if stat.S_ISDIR(st.st_mode):
                    if entry.path in SKIP_PATHS:
                        continue
                    child = Dir(entry.name, entry.path)
                    d.subdirs.append(child)
                    dirs += 1
                    self.queue.put(child)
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
                if len(d.top_files) < KEEP_FILES:
                    heapq.heappush(d.top_files, (fsize, entry.name))
                elif fsize > d.top_files[0][0]:
                    heapq.heapreplace(d.top_files, (fsize, entry.name))
        d.files = files
        with self.lock:
            self.file_count += files
            self.dir_count += 1
            self.byte_count += size
            self.error_count += d.errors
            self.current = d.path

    def _report(self):
        while not self.done.wait(0.25):
            with self.lock:
                msg = {
                    "type": "progress",
                    "files": self.file_count,
                    "dirs": self.dir_count,
                    "bytes": self.byte_count,
                    "current": self.current,
                }
            emit(msg)


def finalize(root):
    """Fill in subtree size, file and folder counts, bottom-up, without recursion."""
    order = []
    stack = [root]
    while stack:
        d = stack.pop()
        order.append(d)
        stack.extend(d.subdirs)
    for d in reversed(order):
        d.size = d.own_size + sum(c.size for c in d.subdirs)
        d.files = d.files + sum(c.files for c in d.subdirs)
        d.dirs = len(d.subdirs) + sum(c.dirs for c in d.subdirs)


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
        for c in d.subdirs:
            if c.size >= threshold:
                child = node_for(c)
                out["children"].append(child)
                stack.append((c, child))
            else:
                rest_size += c.size
                rest_count += 1
        for fsize, fname in d.top_files:
            if fsize >= threshold:
                out["children"].append({"name": fname, "size": fsize, "kind": "file", "files": 1, "dirs": 0})
            else:
                rest_size += fsize
                rest_count += 1
        # Files that never made it into top_files.
        unnamed_files = d.own_size - sum(s for s, _ in d.top_files)
        unnamed_count = max(0, (d.files - sum(c.files for c in d.subdirs)) - len(d.top_files))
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
    args = parser.parse_args(argv)

    if args.cmd == "scan":
        path = os.path.abspath(os.path.expanduser(args.path))
        if not os.path.isdir(path):
            emit({"type": "error", "message": "Not a folder: %s" % path})
            return 1
        started = time.time()
        scanner = Scanner(path, max(1, args.threads))
        root = scanner.run()
        tree = export(root, args.min_fraction)
        emit({
            "type": "result",
            "tree": tree,
            "stats": {
                "files": scanner.file_count,
                "dirs": scanner.dir_count,
                "bytes": root.size,
                "errors": scanner.error_count,
                "seconds": round(time.time() - started, 2),
            },
        })
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        sys.exit(130)
    except BrokenPipeError:
        sys.exit(0)
