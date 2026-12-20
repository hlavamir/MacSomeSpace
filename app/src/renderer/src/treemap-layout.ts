import type { Node } from './tree'

export interface Rect {
  node: Node
  x: number
  y: number
  w: number
  h: number
  /** Nesting level below the zoomed folder (0 = the zoomed folder itself). */
  level: number
  /** True when the folder's name strip is drawn and its children sit below it. */
  header: boolean
  /**
   * Which top-level item of the zoomed folder this sits in, by size rank
   * (0 = biggest); picks the color family. -1 for the zoomed folder itself.
   */
  branch: number
}

export const HEADER = 22
/** Space between a folder's edge and its contents. */
const PAD = 4
/** Below this size a folder is drawn as a single tile. */
const MIN_NEST = 18
/** Below this size nothing is drawn. */
const MIN_DRAW = 1

/**
 * Nested squarified treemap: every folder is a box with a name strip on top,
 * its contents laid out inside it, level by level. The zoomed folder itself has
 * no strip (the breadcrumbs above name it); its contents fill the whole area.
 * Rects come out parents first, so the last rect containing a point is the deepest.
 */
export function layoutTreemap(focus: Node, width: number, height: number): Rect[] {
  const out: Rect[] = []
  const stack: Rect[] = [{ node: focus, x: 0, y: 0, w: width, h: height, level: 0, header: false, branch: -1 }]
  while (stack.length) {
    const r = stack.pop()!
    if (r.w < MIN_DRAW || r.h < MIN_DRAW) continue
    const n = r.node
    const isRoot = r.level === 0
    const hasKids = n.kind === 'dir' && n.children.length > 0
    const nest = hasKids && (isRoot || (r.w >= MIN_NEST + 2 * PAD && r.h >= HEADER + MIN_NEST))
    r.header = nest && !isRoot
    out.push(r)
    if (!nest) continue
    const top = isRoot ? PAD : HEADER
    const kids = n.children.filter((c) => c.size > 0)
    const placed = squarify(kids, r.x + PAD, r.y + top, r.w - 2 * PAD, r.h - top - PAD)
    // Push in reverse so the stack pops them biggest-first (parents still precede children).
    for (let i = placed.length - 1; i >= 0; i--) {
      const p = placed[i]
      stack.push({
        node: p.node,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        level: r.level + 1,
        header: false,
        branch: isRoot ? i : r.branch
      })
    }
  }
  return out
}

interface Placed {
  node: Node
  x: number
  y: number
  w: number
  h: number
}

/** Placed items come back biggest first. */
function squarify(items: Node[], x: number, y: number, w: number, h: number): Placed[] {
  const out: Placed[] = []
  if (w <= 0 || h <= 0 || items.length === 0) return out
  const sorted = items.slice().sort((a, b) => b.size - a.size)
  const total = sorted.reduce((s, n) => s + n.size, 0)
  if (total <= 0) return out
  const scale = (w * h) / total
  const areas = sorted.map((n) => n.size * scale)

  let i = 0
  while (i < sorted.length) {
    const side = Math.min(w, h)
    let rowEnd = i + 1
    let rowArea = areas[i]
    let best = worst(areas, i, rowEnd, rowArea, side)
    while (rowEnd < sorted.length) {
      const nextArea = rowArea + areas[rowEnd]
      const ratio = worst(areas, i, rowEnd + 1, nextArea, side)
      if (ratio > best) break
      best = ratio
      rowArea = nextArea
      rowEnd++
    }
    if (w >= h) {
      // Column on the left.
      const cw = h > 0 ? rowArea / h : 0
      let yy = y
      for (let k = i; k < rowEnd; k++) {
        const hh = cw > 0 ? areas[k] / cw : 0
        out.push({ node: sorted[k], x, y: yy, w: cw, h: hh })
        yy += hh
      }
      x += cw
      w -= cw
    } else {
      // Row along the top.
      const rh = w > 0 ? rowArea / w : 0
      let xx = x
      for (let k = i; k < rowEnd; k++) {
        const ww = rh > 0 ? areas[k] / rh : 0
        out.push({ node: sorted[k], x: xx, y, w: ww, h: rh })
        xx += ww
      }
      y += rh
      h -= rh
    }
    i = rowEnd
  }
  return out
}

/** Worst aspect ratio in areas[from..to) laid along a side of length `side`. */
function worst(areas: number[], from: number, to: number, sum: number, side: number): number {
  if (sum <= 0 || side <= 0) return Infinity
  let max = 0
  let min = Infinity
  for (let k = from; k < to; k++) {
    if (areas[k] > max) max = areas[k]
    if (areas[k] < min) min = areas[k]
  }
  const s2 = side * side
  const sum2 = sum * sum
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min))
}
