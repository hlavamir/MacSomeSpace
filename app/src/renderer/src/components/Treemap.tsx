import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { tileColors, type Palette } from '../palettes'
import { formatBytes, percent, type Node } from '../tree'
import { HEADER, layoutTreemap, type Rect } from '../treemap-layout'

interface Props {
  focus: Node
  version: number
  selected: Node | null
  palette: Palette
  onSelect(node: Node): void
  onZoom(node: Node): void
  onContextMenu(node: Node, x: number, y: number): void
}

const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif'
const FONT_TITLE = `600 11px ${SANS}`
const FONT_NAME = `500 11px ${SANS}`
const FONT_META = `400 10.5px ${SANS}`
const BACKGROUND = '#1b1c20'
/** Half the gutter between neighbouring tiles. */
const GAP = 1

export default function Treemap(props: Props): ReactNode {
  const { focus, version, selected, palette, onSelect, onZoom, onContextMenu } = props
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layerRef = useRef<HTMLCanvasElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<{ rect: Rect; x: number; y: number } | null>(null)

  // Resize and redraw before the browser paints, so dragging the splitter never
  // shows a blank or stale frame. ResizeObserver reports at most once per frame.
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = (): void => {
      const w = el.clientWidth
      const h = el.clientHeight
      flushSync(() => setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h })))
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const rects = useMemo(
    () => (size.w > 0 && size.h > 0 ? layoutTreemap(focus, size.w, size.h) : []),
    // `version` changes when the tree is edited in place.
    [focus, size.w, size.h, version]
  )

  useEffect(() => setHover(null), [rects])

  // Draw every tile once into an offscreen layer; hover and selection go on top.
  useLayoutEffect(() => {
    const dpr = window.devicePixelRatio || 1
    const layer = layerRef.current ?? document.createElement('canvas')
    layerRef.current = layer
    layer.width = Math.max(1, Math.round(size.w * dpr))
    layer.height = Math.max(1, Math.round(size.h * dpr))
    const ctx = layer.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = BACKGROUND
    ctx.fillRect(0, 0, size.w, size.h)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (const r of rects) drawTile(ctx, r, palette)
  }, [rects, size.w, size.h, palette])

  // Copy the layer to the screen and add hover and selection. Runs before paint.
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const layer = layerRef.current
    if (!canvas || !layer) return
    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== layer.width) canvas.width = layer.width
    if (canvas.height !== layer.height) canvas.height = layer.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(layer, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (hover && hover.rect.level > 0) {
      const g = geometry(hover.rect)
      ctx.beginPath()
      ctx.roundRect(g.x, g.y, g.w, g.h, g.radius)
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(g.x + 0.5, g.y + 0.5, Math.max(0, g.w - 1), Math.max(0, g.h - 1), g.radius)
      ctx.stroke()
    }
    const sel = selected ? rects.find((r) => r.node === selected && r.level > 0) : undefined
    if (sel) {
      const g = geometry(sel)
      ctx.save()
      ctx.shadowColor = 'rgba(255,255,255,0.45)'
      ctx.shadowBlur = 10
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(g.x + 1, g.y + 1, Math.max(0, g.w - 2), Math.max(0, g.h - 2), g.radius)
      ctx.stroke()
      ctx.restore()
    }
  }, [rects, hover, selected, size.w, size.h, palette])

  const hit = (e: MouseEvent<HTMLCanvasElement>): Rect | null => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    for (let i = rects.length - 1; i >= 0; i--) {
      const r = rects[i]
      if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r
    }
    return null
  }

  const tip = hover && hover.rect.level > 0 ? tooltipText(hover.rect.node, focus) : null

  return (
    <div className="treemap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        onMouseMove={(e) => {
          const r = hit(e)
          const box = e.currentTarget.getBoundingClientRect()
          setHover(r ? { rect: r, x: e.clientX - box.left, y: e.clientY - box.top } : null)
        }}
        onMouseLeave={() => setHover(null)}
        onMouseDown={(e) => {
          const r = hit(e)
          if (r && e.button === 0) onSelect(r.node)
        }}
        onDoubleClick={(e) => {
          const r = hit(e)
          if (r && r.node.kind === 'dir' && r.node !== focus) onZoom(r.node)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          const r = hit(e)
          if (r) onContextMenu(r.node, e.clientX, e.clientY)
        }}
      />
      {hover && tip && (
        <div
          className="tooltip"
          style={{
            left: Math.max(4, Math.min(hover.x + 14, size.w - 264)),
            top: hover.y + 18 > size.h - 60 ? hover.y - 58 : hover.y + 18
          }}
        >
          <div className="tooltip-name">{tip.name}</div>
          <div className="tooltip-meta">{tip.meta}</div>
        </div>
      )}
    </div>
  )
}

function tooltipText(n: Node, focus: Node): { name: string; meta: string } {
  const rel = n.kind === 'rest' ? n.name : n.path.slice(focus.path.length).replace(/^\//, '')
  let meta = `${formatBytes(n.size)} · ${percent(n.size, focus.size)} of ${focus.parent ? focus.name : 'scan'}`
  if (n.kind === 'dir') meta += ` · ${n.files.toLocaleString('en-US')} files`
  return { name: rel, meta }
}

/** Where a tile is drawn: its layout box minus the gutter, with rounded corners. */
function geometry(r: Rect): { x: number; y: number; w: number; h: number; radius: number } {
  const w = Math.max(0, r.w - 2 * GAP)
  const h = Math.max(0, r.h - 2 * GAP)
  const max = r.header ? 7 : 5
  return { x: r.x + GAP, y: r.y + GAP, w, h, radius: Math.max(0, Math.min(max, w / 3, h / 3)) }
}

function drawTile(ctx: CanvasRenderingContext2D, r: Rect, palette: Palette): void {
  if (r.level === 0) return // the zoomed folder is the background
  const g = geometry(r)
  if (g.w < 0.5 || g.h < 0.5) return
  const n = r.node
  const c = tileColors(palette, r.branch, r.level, nameSalt(n.name))

  let fill: string
  let text: string
  let meta: string
  if (n.kind === 'rest') {
    fill = c.rest
    text = c.restText
    meta = c.restText
  } else if (n.kind === 'file') {
    fill = c.file
    text = c.fileText
    meta = c.fileMeta
  } else if (r.header) {
    fill = c.folder
    text = c.folderTitle
    meta = c.folderMeta
  } else {
    fill = c.closedFolder
    text = c.lightText
    meta = c.lightMeta
  }

  ctx.fillStyle = fill
  if (g.radius < 1) {
    ctx.fillRect(g.x, g.y, g.w, g.h)
  } else {
    ctx.beginPath()
    ctx.roundRect(g.x, g.y, g.w, g.h, g.radius)
    ctx.fill()
  }

  const name = n.name
  const sizeText = formatBytes(n.size)
  if (r.header) {
    // Folder: name on the left of its title strip, size on the right when there's room.
    if (g.w < 40) return
    const mid = r.y + HEADER / 2 + 0.5
    ctx.font = FONT_META
    const sizeW = ctx.measureText(sizeText).width
    ctx.font = FONT_TITLE
    const nameW = ctx.measureText(name).width
    ctx.fillStyle = text
    if (nameW + sizeW + 24 <= g.w) {
      ctx.fillText(name, g.x + 8, mid)
      ctx.font = FONT_META
      ctx.fillStyle = meta
      ctx.textAlign = 'right'
      ctx.fillText(sizeText, g.x + g.w - 8, mid)
      ctx.textAlign = 'left'
    } else {
      drawFitted(ctx, name, g.x + 8, mid, g.w - 16)
    }
    return
  }
  // Tile: name and size in the top-left corner.
  if (g.w < 44 || g.h < 22) return
  ctx.font = FONT_NAME
  ctx.fillStyle = text
  const shown = drawFitted(ctx, name, g.x + 7, g.y + 12, g.w - 14)
  if (shown && g.h >= 38) {
    ctx.font = FONT_META
    if (ctx.measureText(sizeText).width <= g.w - 14) {
      ctx.fillStyle = meta
      ctx.fillText(sizeText, g.x + 7, g.y + 26)
    }
  }
}

/** A number from a name, so a file keeps its shade when the tree is rebuilt. */
function nameSalt(name: string): number {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** Draw text, truncated with an ellipsis to fit; nothing when too little would show. */
function drawFitted(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number): boolean {
  if (maxW <= 8) return false
  if (ctx.measureText(text).width <= maxW) {
    ctx.fillText(text, x, y)
    return true
  }
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid
    else hi = mid - 1
  }
  // Too few letters left to be readable: better no label than "p…".
  if (lo < Math.min(5, text.length)) return false
  ctx.fillText(text.slice(0, lo) + '…', x, y)
  return true
}
