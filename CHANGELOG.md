# Changelog

What changed in each released version of MacSomeSpace. Versions follow
[semantic versioning](https://semver.org/): **minor** = new features, **patch** = fixes and
small changes. The number goes up with every commit that changes the app, so released
versions can skip numbers. Releases are tagged `vX.Y.Z`.

## Unreleased

## 1.0.7 — 2026-12-22

- New: **Delete Permanently**, for disks that have no Trash, such as many network drives (NAS). It asks first, and can't be undone. If moving something to the Trash fails, the message offers it too. Shortcut: ⌥⌘⌫.
- It won't delete your home folder, or a folder that another disk or network share is connected in.
- **Delete** is now called **Move to Trash**.

## 1.0.6 — 2026-12-22

- The scan line is now a progress bar, also the first time you scan a folder. It's an estimate, because the total isn't known until the scan ends.
- **Open in Finder** and **Delete** work while a scan is still running.
- "N smaller items" can be opened in Finder: it opens the folder they are in.
- When Delete is greyed out, pointing at it says why.
- Fixed: cancelling a rescan filled the progress line as if the scan had finished.

## 1.0.5 — 2026-12-22

The first release.

- Pick a folder and see what's in it: a list sorted by size next to a map where bigger items get bigger blocks.
- Results show up after about a second and refresh every 3 seconds while the scan runs, with a progress line under the header.
- Open any item in Finder, or move it to the Trash after a confirmation.
- Three color palettes for the map: Aurora, Ember and Slate.
