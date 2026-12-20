import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { formatBytes, percent, type Node } from '../tree'
import { HEADER, layoutTreemap, type Rect } from '../treemap-layout'

interface Props {
  focus: Node
  version: number
  selected: Node | null
  onSelect(node: Node): void
  onZoom(node: Node): void
  onContextMenu(node: Node, x: number, y: number): void
}

const FONT = '11px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", sans-serif'
const ACCENT = '#4c9eff'

function dirColor(level: number): string {
  const hue = (212 + level * 38) % 360
  return `hsl(${hue} 32% ${Math.min(17 + level * 3, 32)}%)`
}

function fileColor(level: number): string {
  const hue = (212 + (level - 1) * 38) % 360
  return `hsl(${hue} 42% 40%)`
}

export default function Treemap({ focus, version, selected, onSelect, onZoom, onContextMenu }: Props): ReactNode {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layerRef = useRef<HTMLCanvasElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hover, setHover] = useState<{ rect: Rect; x: number; y: number } | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const rects = useMemo(
    () => (size.w > 0 && size.h > 0 ? layoutTreemap(focus, size.w, size.h) : []),
    // `version` changes when the tree is edited in place.
    [focus, size.w, size.h, version]
  )

  useEffect(() => setHover(null), [rects])

  // Draw every box once into an offscreen layer; hover and selection go on top.
  useEffect(() => {
    const dpr = window.devicePixelRatio || 1
    const layer = layerRef.current ?? document.createElement('canvas')
    layerRef.current = layer
    layer.width = Math.max(1, Math.round(size.w * dpr))
    layer.height = Math.max(1, Math.round(size.h * dpr))
    const ctx = layer.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#121316'
    ctx.fillRect(0, 0, size.w, size.h)
    ctx.font = FONT
    ctx.textBaseline = 'middle'
    const hatch = hatchPattern(ctx)
    for (const r of rects) drawRect(ctx, r, hatch)
  }, [rects, size.w, size.h])

  useEffect(() => {
    const canvas = canvasRef.current
    const layer = layerRef.current
    if (!canvas || !layer) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = layer.width
    canvas.height = layer.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(layer, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (hover) {
      const r = hover.rect
      ctx.fillStyle = 'rgba(255,255,255,0.10)'
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'
      ctx.lineWidth = 1
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, Math.max(0, r.w - 1), Math.max(0, r.h - 1))
    }
    const sel = selected ? rects.find((r) => r.node === selected) : undefined
    if (sel) {
      ctx.strokeStyle = ACCENT
      ctx.lineWidth = 2
      ctx.strokeRect(sel.x + 1, sel.y + 1, Math.max(0, sel.w - 2), Math.max(0, sel.h - 2))
    }
  }, [rects, hover, selected, size.w, size.h])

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

  const tip = hover && tooltipText(hover.rect.node, focus)

  return (
    <div className="treemap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h }}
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
            left: Math.min(hover.x + 14, size.w - 260),
            top: hover.y + 18 > size.h - 60 ? hover.y - 56 : hover.y + 18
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
  const rel = n === focus || n.kind === 'rest' ? n.name : n.path.slice(focus.path.length).replace(/^\//, '')
  let meta = `${formatBytes(n.size)} · ${percent(n.size, focus.size)} of ${focus.parent ? focus.name : 'scan'}`
  if (n.kind === 'dir') meta += ` · ${n.files.toLocaleString('en-US')} files`
  return { name: n.parent ? rel : n.path, meta }
}

function drawRect(ctx: CanvasRenderingContext2D, r: Rect, hatch: CanvasPattern | null): void {
  const { x, y, w, h, node, level } = r
  if (node.kind === 'rest') {
    ctx.fillStyle = '#25262b'
    ctx.fillRect(x, y, w, h)
    if (hatch) {
      ctx.fillStyle = hatch
      ctx.fillRect(x, y, w, h)
    }
  } else if (node.kind === 'file') {
    ctx.fillStyle = fileColor(level)
    ctx.fillRect(x, y, w, h)
    // A soft top-left highlight gives each file block some depth.
    if (w > 4 && h > 4) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fillRect(x, y, w, Math.min(h, 3))
    }
  } else {
    ctx.fillStyle = dirColor(level)
    ctx.fillRect(x, y, w, h)
    if (r.header) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)'
      ctx.fillRect(x, y, w, HEADER)
    }
  }
  if (w >= 2 && h >= 2) {
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
  }

  // Labels: folders in their name strip, files and blocks centred when they fit.
  const label = node.parent ? node.name : node.path
  const sizeText = formatBytes(node.size)
  if (r.header) {
    if (w > 30) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)'
      ctx.textAlign = 'left'
      drawFitted(ctx, `${label}  ${sizeText}`, label, x + 5, y + HEADER / 2 + 0.5, w - 10)
    }
  } else if (w > 36 && h > 16) {
    ctx.fillStyle = node.kind === 'rest' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.82)'
    ctx.textAlign = 'center'
    const cx = x + w / 2
    if (h > 32 && ctx.measureText(sizeText).width <= w - 8) {
      drawFitted(ctx, label, label, cx, y + h / 2 - 7, w - 8)
      ctx.fillStyle = 'rgba(255,255,255,0.5)'
      ctx.fillText(sizeText, cx, y + h / 2 + 7)
    } else {
      drawFitted(ctx, label, label, cx, y + h / 2, w - 8)
    }
  }
}

/** Draw `full` if it fits, else `short` truncated with an ellipsis. */
function drawFitted(ctx: CanvasRenderingContext2D, full: string, short: string, x: number, y: number, maxW: number): void {
  if (maxW <= 8) return
  if (ctx.measureText(full).width <= maxW) {
    ctx.fillText(full, x, y)
    return
  }
  let text = short
  if (ctx.measureText(text).width <= maxW) {
    ctx.fillText(text, x, y)
    return
  }
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid
    else hi = mid - 1
  }
  // Too few letters left to be readable: better no label than "p…".
  if (lo < Math.min(5, text.length)) return
  text = text.slice(0, lo) + '…'
  ctx.fillText(text, x, y)
}

function hatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas')
  tile.width = 8
  tile.height = 8
  const t = tile.getContext('2d')
  if (!t) return null
  t.strokeStyle = 'rgba(255,255,255,0.06)'
  t.lineWidth = 1
  t.beginPath()
  t.moveTo(0, 8)
  t.lineTo(8, 0)
  t.stroke()
  return ctx.createPattern(tile, 'repeat')
}
