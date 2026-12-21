// Draws the app icon and writes it to resources/: icon.svg (the source),
// icon.png (1024 px, used for the Dock in development) and icon.icns (used by
// build.command). Run it with `npm run icon` after changing the design below.
//
// It runs inside Electron so Chromium does the drawing; sips and iconutil
// (both part of macOS) make the smaller sizes and the .icns.

const { app, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const OUT = join(__dirname, '..', 'resources')
const SIZE = 1024

// ---- colours ---------------------------------------------------------------

/** OKLCH to an sRGB hex string, so the SVG also renders where OKLCH isn't supported. */
function oklch(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ]
  return (
    '#' +
    lin
      .map((x) => {
        const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.max(x, 0) ** (1 / 2.4) - 0.055
        return Math.round(Math.min(Math.max(v, 0), 1) * 255)
          .toString(16)
          .padStart(2, '0')
      })
      .join('')
  )
}

// ---- shapes ----------------------------------------------------------------

/**
 * The macOS icon outline: an 824 px rounded square on a 1024 px canvas. Each
 * corner is a quarter superellipse (n = 3), so the curve runs into the straight
 * sides without a kink, like Apple's continuous corners.
 */
function squircle(x0, y0, size, e = 260, n = 3, steps = 48) {
  const x1 = x0 + size
  const y1 = y0 + size
  // [corner centre x, y, direction x, y, start angle]
  const corners = [
    [x1 - e, y0 + e, 1, -1],
    [x1 - e, y1 - e, 1, 1],
    [x0 + e, y1 - e, -1, 1],
    [x0 + e, y0 + e, -1, -1]
  ]
  const pts = []
  corners.forEach(([cx, cy, dx, dy], k) => {
    for (let i = 0; i <= steps; i++) {
      // Walk each corner clockwise: from the side before it to the side after it.
      let t = (i / steps) * (Math.PI / 2)
      if (k % 2 === 0) t = Math.PI / 2 - t
      const c = Math.cos(t) ** (2 / n)
      const s = Math.sin(t) ** (2 / n)
      pts.push(`${(cx + dx * e * c).toFixed(2)} ${(cy + dy * e * s).toFixed(2)}`)
    }
  })
  return `M${pts.join('L')}Z`
}

// A small treemap like the one in the app: one folder opened up into its
// children on the left, top-level items of the Aurora palette on the right.
// [x, y, width, height, radius, lightness, chroma, hue]
const TILES = [
  [186, 186, 348, 652, 36, 0.36, 0.06, 272], // the opened folder
  [202, 202, 316, 358, 24, 0.74, 0.13, 272],
  [202, 576, 178, 246, 24, 0.65, 0.13, 272],
  [396, 576, 122, 246, 24, 0.82, 0.09, 272],
  [554, 186, 284, 292, 36, 0.75, 0.12, 200],
  [554, 498, 284, 174, 36, 0.77, 0.12, 150],
  [554, 692, 152, 146, 36, 0.72, 0.13, 330],
  [726, 692, 112, 146, 36, 0.82, 0.12, 85]
]

function svg() {
  const shape = squircle(100, 100, 824)
  const defs = []
  const tiles = TILES.map(([x, y, w, h, r, L, C, hue], i) => {
    // A faint top-to-bottom shade, so the tiles aren't completely flat.
    defs.push(
      `<linearGradient id="t${i}" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0" stop-color="${oklch(L + 0.035, C, hue)}"/>` +
        `<stop offset="1" stop-color="${oklch(L - 0.035, C, hue)}"/>` +
        `</linearGradient>`
    )
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#t${i})"/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${SIZE}" height="${SIZE}" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${oklch(0.3, 0.014, 272)}"/>
      <stop offset="1" stop-color="${oklch(0.2, 0.01, 272)}"/>
    </linearGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.16"/>
      <stop offset="0.5" stop-color="#fff" stop-opacity="0.03"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0.07"/>
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="125%">
      <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity="0.32"/>
    </filter>
    <clipPath id="clip"><path d="${shape}"/></clipPath>
    ${defs.join('\n    ')}
  </defs>
  <path d="${shape}" fill="url(#bg)" filter="url(#shadow)"/>
  <g clip-path="url(#clip)">
    ${tiles.join('\n    ')}
    <path d="${shape}" fill="none" stroke="url(#rim)" stroke-width="5"/>
  </g>
</svg>
`
}

// ---- rendering -------------------------------------------------------------

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.dock?.hide()

app.whenReady().then(async () => {
  const source = svg()
  writeFileSync(join(OUT, 'icon.svg'), source)

  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  })
  const html = `<!doctype html><html><body style="margin:0;overflow:hidden;background:transparent">${source}</body></html>`
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  await new Promise((r) => setTimeout(r, 300))
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: SIZE, height: SIZE })
  const big = image.getSize().width === SIZE ? image : image.resize({ width: SIZE, height: SIZE, quality: 'best' })
  const png = join(OUT, 'icon.png')
  writeFileSync(png, big.toPNG())

  const work = mkdtempSync(join(tmpdir(), 'mss-icon-'))
  const set = join(work, 'icon.iconset')
  execFileSync('mkdir', [set])
  for (const pt of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const px = pt * scale
      const name = `icon_${pt}x${pt}${scale === 2 ? '@2x' : ''}.png`
      execFileSync('sips', ['-z', String(px), String(px), png, '--out', join(set, name)], { stdio: 'ignore' })
    }
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', join(OUT, 'icon.icns')])
  rmSync(work, { recursive: true, force: true })
  console.log('Wrote resources/icon.svg, icon.png and icon.icns')
  app.quit()
})
