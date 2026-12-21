// Treemap color palettes. Each top-level item of the zoomed folder gets one hue
// (biggest first); everything inside it uses tints of that hue. Colors are OKLCH,
// so every hue in a palette reads equally light.

export interface Palette {
  id: PaletteId
  name: string
  /** Hue angles in OKLCH, assigned to top-level items by size rank. */
  hues: number[]
  /** Colorfulness of file tiles. */
  chroma: number
  /** Lightness of file tiles (0–1). */
  fileL: number
}

export type PaletteId = 'aurora' | 'ember' | 'slate'

export const PALETTES: Palette[] = [
  { id: 'aurora', name: 'Aurora', hues: [272, 200, 150, 330, 235, 85, 300, 175], chroma: 0.12, fileL: 0.7 },
  { id: 'ember', name: 'Ember', hues: [28, 80, 345, 55, 8, 100, 320, 40], chroma: 0.13, fileL: 0.72 },
  { id: 'slate', name: 'Slate', hues: [250, 200, 280, 225, 185, 265, 215, 240], chroma: 0.045, fileL: 0.7 }
]

export const DEFAULT_PALETTE: PaletteId = 'ember'

export function paletteById(id: string | null): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES.find((p) => p.id === DEFAULT_PALETTE)!
}

export function hueOf(p: Palette, branch: number): number {
  if (branch < 0) return p.hues[0]
  return p.hues[branch % p.hues.length]
}

/** CSS colors for a tile, by kind and nesting level. */
export function tileColors(p: Palette, branch: number, level: number, salt: number) {
  const h = hueOf(p, branch)
  const c = p.chroma
  const depth = Math.min(Math.max(level - 1, 0), 5)
  // Small lightness differences between neighbouring files, so they don't merge.
  const jitter = ((salt % 5) - 2) * 0.008
  const frameL = 0.255 + depth * 0.028
  const frameC = (0.012 + c * 0.2).toFixed(3)
  return {
    folder: `oklch(${frameL.toFixed(3)} ${frameC} ${h})`,
    folderTitle: `oklch(0.93 ${(c * 0.35).toFixed(3)} ${h})`,
    folderMeta: `oklch(0.74 ${(c * 0.35).toFixed(3)} ${h})`,
    closedFolder: `oklch(${(p.fileL - 0.16).toFixed(3)} ${(c * 0.75).toFixed(3)} ${h})`,
    // Files take the folder frames' muted tone, so they sit in the grid like
    // folders do; color marks folders, which are what can be opened up.
    file: `oklch(${(frameL + 0.055 + jitter).toFixed(3)} ${frameC} ${h})`,
    fileText: `oklch(0.86 ${(c * 0.3).toFixed(3)} ${h})`,
    fileMeta: `oklch(0.7 ${(c * 0.3).toFixed(3)} ${h})`,
    lightText: `oklch(0.95 ${(c * 0.2).toFixed(3)} ${h})`,
    lightMeta: `oklch(0.95 ${(c * 0.2).toFixed(3)} ${h} / 0.6)`,
    rest: `oklch(0.3 0.008 ${h})`,
    restText: `oklch(0.7 0.01 ${h})`
  }
}

/** A few colors to preview the palette in the switcher. */
export function swatches(p: Palette): string[] {
  return p.hues.slice(0, 3).map((h) => `oklch(${p.fileL} ${p.chroma} ${h})`)
}
