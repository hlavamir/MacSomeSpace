<div align="center">

<img src="app/resources/icon.png" width="112" alt="MacSomeSpace icon">

# MacSomeSpace

**See what's taking up space on your Mac, and clear it out.**

</div>

![MacSomeSpace showing a home folder: a list of folders sorted by size on the left, a map of nested blocks on the right](.github/screenshot.png)

<div align="center"><sub>Example data. No real files were harmed.</sub></div>

MacSomeSpace is a small, dark-mode disk space analyzer for macOS, in the spirit of TreeSize and SpaceSniffer on Windows. Pick a folder and it shows everything inside as a list sorted by size, next to a map where bigger items get bigger blocks.

## Features

- **List and map, side by side.** Select something in one and it's highlighted in the other. Double-click a folder in the map to zoom in.
- **Results while it scans.** The first ones show up after about a second and refresh every 3 seconds.
- **Fast.** A home folder with 4 million files takes about 40 seconds on an Apple silicon Mac.
- **Real sizes.** It counts the space files take up on disk, and counts hard-linked files once.
- **Safe deletes.** Deleting asks first, then moves the item to the Trash, so you can put it back.
- **Three color palettes.** Folders get the color and files stay muted, so the folders worth opening stand out.
- **Private.** Scanning happens on your Mac, and the app makes no network requests.

## Install

There's no ready-made download yet, so you build the app yourself. You need macOS 13 or later, [Node.js](https://nodejs.org) 22.22 or later, and Python 3.9 or later.

```bash
git clone https://github.com/hlavamir/MacSomeSpace.git
cd MacSomeSpace
./build.command
```

This creates `dist/MacSomeSpace.app`. Drag it to your Applications folder. The finished app runs without Node or Python.

The build is for your own Mac: it matches your processor and isn't notarized by Apple, so other Macs will block it by default.

## Tips

| To do this | Do this |
| --- | --- |
| Zoom in | Double-click a folder in the map, or press <kbd>Return</kbd> in the list |
| Zoom out | Click a folder in the path above the map |
| Open in Finder | Right-click the item, or press <kbd>⌘</kbd> <kbd>O</kbd> in the list |
| Move to the Trash | Right-click the item, or press <kbd>⌘</kbd> <kbd>⌫</kbd> in the list |
| Scan protected folders, such as Mail | Give the app Full Disk Access in System Settings → Privacy & Security |

## Development

The app is Electron, React and TypeScript, with a Python scanner that uses only the standard library.

```bash
cd app
npm install
npm run dev
```

[app/README.md](app/README.md) covers the code layout, the build and how versions are bumped. Design decisions and background are in the [project wiki](docs/index.md).
