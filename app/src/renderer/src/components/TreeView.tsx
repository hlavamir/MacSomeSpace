import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { formatBytes, percent, sortedChildren, type Node, type SortKey } from '../tree'

const ROW = 24
const INDENT = 14

interface Props {
  root: Node
  version: number
  sortKey: SortKey
  selected: Node | null
  onSelect(node: Node): void
  onActivate(node: Node): void
  onContextMenu(node: Node, x: number, y: number): void
  onOpen(node: Node): void
  onDelete(node: Node, permanently: boolean): void
}

interface Row {
  node: Node
  expandable: boolean
  open: boolean
}

export default function TreeView(props: Props): ReactNode {
  const { root, version, sortKey, selected, onSelect, onActivate, onContextMenu, onOpen, onDelete } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  // Open folders by path, so they stay open when a scan in progress rebuilds the tree.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([root.path]))
  const [scrollTop, setScrollTop] = useState(0)
  const [viewHeight, setViewHeight] = useState(600)

  // Another folder starts with only its top folder open.
  useEffect(() => setExpanded(new Set([root.path])), [root.path])

  // Reveal the selection: open every folder above it.
  useEffect(() => {
    if (!selected) return
    setExpanded((prev) => {
      let changed = false
      const next = new Set(prev)
      for (let n = selected.parent; n; n = n.parent) {
        if (!next.has(n.path)) {
          next.add(n.path)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [selected])

  const rows = useMemo(() => {
    const out: Row[] = []
    const walk = (n: Node): void => {
      const expandable = n.children.length > 0
      const open = expandable && expanded.has(n.path)
      out.push({ node: n, expandable, open })
      if (open) for (const c of sortedChildren(n, sortKey)) walk(c)
    }
    walk(root)
    return out
    // `version` changes when the tree is edited in place.
  }, [root, expanded, sortKey, version])

  const selectedIndex = selected ? rows.findIndex((r) => r.node === selected) : -1

  // Scroll the selection into view when it changes from outside (e.g. the treemap).
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || selectedIndex < 0) return
    const top = selectedIndex * ROW
    if (top < el.scrollTop) el.scrollTop = top
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight
  }, [selectedIndex])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewHeight(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const toggle = (n: Node, open?: boolean): void => {
    setExpanded((prev) => {
      const next = new Set(prev)
      const shouldOpen = open ?? !next.has(n.path)
      if (shouldOpen) next.add(n.path)
      else next.delete(n.path)
      return next
    })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (selectedIndex < 0) return
    const row = rows[selectedIndex]
    const n = row.node
    if (e.key === 'ArrowDown') {
      if (selectedIndex < rows.length - 1) onSelect(rows[selectedIndex + 1].node)
    } else if (e.key === 'ArrowUp') {
      if (selectedIndex > 0) onSelect(rows[selectedIndex - 1].node)
    } else if (e.key === 'ArrowRight') {
      if (row.expandable && !row.open) toggle(n, true)
      else if (row.open) onSelect(rows[selectedIndex + 1].node)
    } else if (e.key === 'ArrowLeft') {
      if (row.open) toggle(n, false)
      else if (n.parent) onSelect(n.parent)
    } else if (e.key === 'Enter') {
      onActivate(n)
    } else if (e.key === 'o' && e.metaKey) {
      onOpen(n)
    } else if (e.key === 'Backspace' && e.metaKey) {
      onDelete(n, e.altKey) // ⌥⌘⌫ skips the Trash, as in Finder
    } else {
      return
    }
    e.preventDefault()
  }

  const first = Math.max(0, Math.floor(scrollTop / ROW) - 10)
  const last = Math.min(rows.length, Math.ceil((scrollTop + viewHeight) / ROW) + 10)

  return (
    <div
      className="tree"
      ref={scrollRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
    >
      <div style={{ height: rows.length * ROW, position: 'relative' }}>
        {rows.slice(first, last).map((row, i) => {
          const n = row.node
          const parentSize = n.parent ? n.parent.size : n.size
          const share = parentSize > 0 ? n.size / parentSize : 0
          return (
            <div
              key={n.path}
              className={`tree-row kind-${n.kind}${n === selected ? ' selected' : ''}`}
              style={{ top: (first + i) * ROW, height: ROW }}
              onMouseDown={() => onSelect(n)}
              onDoubleClick={() => (row.expandable ? toggle(n) : onActivate(n))}
              onContextMenu={(e) => {
                e.preventDefault()
                onContextMenu(n, e.clientX, e.clientY)
              }}
              title={n.kind === 'rest' ? n.name : n.path}
            >
              <span className="tree-name" style={{ paddingLeft: 6 + n.depth * INDENT }}>
                <span
                  className={`chevron${row.expandable ? '' : ' hidden'}${row.open ? ' open' : ''}`}
                  onMouseDown={(e) => {
                    e.stopPropagation()
                    if (row.expandable) toggle(n)
                  }}
                >
                  ▸
                </span>
                <span className={`icon icon-${n.kind}`} />
                <span className="tree-label">{n.parent ? n.name : n.path}</span>
              </span>
              <span className="tree-bar" title={percent(n.size, parentSize)}>
                <span style={{ width: `${Math.max(share * 100, share > 0 ? 2 : 0)}%` }} />
              </span>
              <span className="tree-size">{formatBytes(n.size)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
