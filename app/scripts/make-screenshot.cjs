// Takes the README screenshot: runs the built app on a made-up home folder and
// writes .github/screenshot.png. Run it with `npm run screenshot`.
//
// Nothing below exists on disk. The app is given a stand-in for the Python
// scanner (through MSS_PYTHON) that prints this folder tree as its result.

const { app, BrowserWindow, dialog } = require('electron')
const { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const APP = join(__dirname, '..')
const OUT = join(APP, '..', '.github')
const ROOT = '/Users/sam'
const SELECT = 'old-laptop-backup.zip'

// ---- the made-up folder ----------------------------------------------------

let seed = 7
const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

/** Splits `total` MB over the names, unevenly, like real folders. */
function split(total, names, make = (mb) => mb) {
  const weights = names.map(() => 0.25 + random() ** 2 * 1.6)
  const sum = weights.reduce((a, b) => a + b, 0)
  return Object.fromEntries(names.map((n, i) => [n, make((total * weights[i]) / sum)]))
}
const numbered = (n, prefix, ext, start = 1) =>
  Array.from({ length: n }, (_, i) => `${prefix}${String(start + i).padStart(4, '0')}${ext}`)
/** About `count` small files that the scanner folds into one "N smaller items" entry. */
const rest = (count, mb) => {
  const n = Math.round(count * (0.6 + random() * 0.8))
  return { [`${n} smaller items`]: { rest: n, mb } }
}
/** A folder of similar files, such as photos: the bigger ones by name, then the rest. */
const files = (prefix, ext, shown, count) => (mb) => ({
  ...split(mb * 0.93, numbered(shown, prefix, ext, 100 + Math.floor(random() * 8000))),
  ...rest(count, mb * 0.07)
})
const PARTS = [
  'core', 'assets', 'data', 'images', 'models', 'runtime', 'media', 'index', 'themes', 'plugins',
  'history', 'locale', 'shaders', 'sessions', 'previews', 'fonts', 'modules', 'logs', 'schemas', 'tmp'
]
/** A folder of `n` subfolders, such as an app's support files. */
const folders = (n, count) => (mb) => {
  const start = Math.floor(random() * PARTS.length)
  const names = Array.from({ length: n }, (_, i) => PARTS[(start + i * 7) % PARTS.length])
  return { ...split(mb * 0.96, names, (m) => rest(count / n, m)), ...rest(count / 10, mb * 0.04) }
}

// Numbers are file sizes in MB; objects are folders.
const HOME = {
  Movies: {
    'Iceland Road Trip': {
      'Raw Footage': split(33800, numbered(14, 'CLIP_', '.MP4', 412)),
      Proxies: split(5200, numbered(18, 'CLIP_', '_proxy.mov', 412)),
      Exports: { 'iceland-final-4k.mov': 8900, 'iceland-final-1080p.mp4': 2100, 'teaser.mp4': 640 }
    },
    'Garden Timelapse': {
      Frames: split(9600, ['March', 'April', 'May', 'June', 'July', 'August'], files('frame_', '.tif', 22, 1400)),
      'garden-v3.mov': 4300
    },
    'Birthday 2025.mov': 6200,
    'School Play.mov': 3900
  },
  Pictures: {
    'Photo Library': {
      originals: split(38200, [...'0123456789ABCDEF'], files('IMG_', '.heic', 16, 1150)),
      resources: split(6100, ['derivatives', 'renders', 'streams'], folders(12, 2300)),
      database: { 'library.sqlite': 1450, 'search.sqlite': 420 }
    },
    'Film Scans': split(8700, ['Roll 01', 'Roll 02', 'Roll 03', 'Roll 04', 'Roll 05'], files('scan-', '.tif', 18, 20))
  },
  Library: {
    'Application Support': split(
      15400,
      ['Map Tiles', 'Notes Sync', 'Podcast Player', 'Photo Editor', 'Chat', 'Game Saves', 'Mail Import'],
      folders(9, 860)
    ),
    Caches: split(11800, ['Browser', 'Music Streaming', 'Video Editor', 'Package Manager', 'Fonts', 'Updates'], folders(11, 3100)),
    Containers: split(5600, ['Calendar', 'Reminders', 'Weather', 'Books'], folders(6, 420))
  },
  Projects: {
    'weather-station': {
      node_modules: split(1900, ['charts', 'bundler', 'compiler', 'icons', 'maps', 'testing', 'polyfills'], folders(5, 900)),
      data: { 'readings-2024.csv': 2800, 'readings-2025.csv': 3300 },
      '.git': split(1200, ['objects', 'lfs'], folders(8, 640))
    },
    'bird-classifier': {
      datasets: split(12400, ['train', 'validation', 'test'], folders(18, 5200)),
      checkpoints: split(9300, numbered(5, 'epoch-', '.ckpt', 10)),
      '.venv': split(3700, ['torch', 'numpy', 'pillow', 'scipy'], folders(8, 1800))
    },
    'recipe-site': split(1700, ['node_modules', 'public', '.git', 'dist'], folders(6, 700))
  },
  Downloads: {
    [SELECT]: 14200,
    'linux-desktop.iso': 5100,
    'stock-textures.zip': 3600,
    'Conference Talks': split(4800, ['01 Opening.mp4', '02 Maps.mp4', '03 Sensors.mp4', '04 Closing.mp4']),
    'printer-driver.dmg': 780,
    'floor-plan.pdf': 210
  },
  Music: {
    Recordings: {
      'Kitchen Demos': split(4200, ['Take 1.wav', 'Take 2.wav', 'Take 3.wav', 'Take 4.wav', 'Mixdown.wav']),
      'Choir Rehearsal': split(3100, ['Part 1.wav', 'Part 2.wav', 'Part 3.wav'])
    },
    'Sample Packs': split(6900, ['Drums', 'Strings', 'Field Recordings', 'Synths', 'Voices'], folders(10, 310))
  },
  Documents: {
    Archive: split(3400, ['2021', '2022', '2023', '2024'], folders(6, 530)),
    'Scanned Letters': split(1500, ['Box A', 'Box B'], files('letter-', '.pdf', 14, 140)),
    'thesis-figures.psd': 1300
  }
}

/** The scanner's output format: sizes, counts, children biggest first. */
function node(name, value) {
  if (typeof value === 'number') return { name, size: Math.round(value * 1e6), kind: 'file', files: 1, dirs: 0 }
  if (value.rest) return { name, size: Math.round(value.mb * 1e6), kind: 'rest', files: value.rest, dirs: 0 }
  const children = Object.entries(value).map(([n, v]) => node(n, v))
  children.sort((a, b) => b.size - a.size)
  const sum = (key) => children.reduce((s, c) => s + c[key], 0)
  const dirs = sum('dirs') + children.filter((c) => c.kind === 'dir').length
  return { name, size: sum('size'), kind: 'dir', files: sum('files'), dirs, children }
}

// ---- running the app on it -------------------------------------------------

const work = mkdtempSync(join(tmpdir(), 'mss-shot-'))
const tree = node(ROOT, HOME)
const stats = { files: tree.files, dirs: tree.dirs, bytes: tree.size, errors: 0, seconds: 1.2 }
writeFileSync(join(work, 'result.json'), JSON.stringify({ type: 'result', tree, stats }) + '\n')
writeFileSync(join(work, 'scanner'), `#!/bin/sh\ncat '${join(work, 'result.json')}'\n`)
chmodSync(join(work, 'scanner'), 0o755)

process.env.MSS_PYTHON = join(work, 'scanner')
app.setPath('userData', join(work, 'profile')) // default palette, no saved history
app.getAppPath = () => APP
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [ROOT] })
require(join(APP, 'out/main/index.js'))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function shoot() {
  await app.whenReady()
  let win
  while (!(win = BrowserWindow.getAllWindows()[0]) || !win.isVisible()) await sleep(50)
  const js = (code) => win.webContents.executeJavaScript(code)
  const until = async (code) => {
    for (let i = 0; i < 100; i++) {
      if (await js(code)) return
      await sleep(100)
    }
    throw new Error(`Timed out waiting for: ${code}`)
  }
  const row = (name) => `[...document.querySelectorAll('.tree-row')].find((r) => r.textContent.includes(${JSON.stringify(name)}))`
  const press = (name) => js(`${row(name)}.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))`)
  const key = (k) => js(`document.querySelector('.tree').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`)

  await until(`!!document.querySelector('.header button.primary')`)
  await js(`document.querySelector('.header button.primary').click()`)
  await until(`!!document.querySelector('.tree-row')`)
  // Open a few folders, then select a file worth deleting.
  for (const name of ['Movies', 'Iceland Road Trip', 'Downloads']) {
    await press(name)
    await sleep(100)
    await key('ArrowRight')
    await sleep(100)
  }
  await press(SELECT)
  await js(`document.querySelector('.tree').scrollTop = 0`)
  await sleep(1200) // let the progress line fade out

  // capturePage leaves out what macOS draws: add the window buttons and corners.
  const shot = (await win.webContents.capturePage()).toDataURL()
  const png = await js(`(async () => {
    const img = new Image()
    img.src = ${JSON.stringify(shot)}
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')
    const s = img.width / innerWidth
    g.scale(s, s)
    g.beginPath()
    g.roundRect(0, 0, innerWidth, innerHeight, 12)
    g.clip()
    g.drawImage(img, 0, 0, innerWidth, innerHeight)
    ;['#ff5f57', '#febc2e', '#28c840'].forEach((color, i) => {
      g.fillStyle = color
      g.beginPath()
      g.arc(20 + i * 20, 22, 6, 0, 2 * Math.PI)
      g.fill()
    })
    return c.toDataURL('image/png')
  })()`)
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, 'screenshot.png'), Buffer.from(png.split(',')[1], 'base64'))
  console.log('Wrote .github/screenshot.png')
}

shoot()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => {
    rmSync(work, { recursive: true, force: true })
    app.exit(process.exitCode ?? 0)
  })
