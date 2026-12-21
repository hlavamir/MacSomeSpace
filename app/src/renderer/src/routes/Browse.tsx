import { useCallback, useEffect, useMemo, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import ContextMenu, { type MenuItem, type MenuState } from '../components/ContextMenu'
import Treemap from '../components/Treemap'
import TreeView from '../components/TreeView'
import { PALETTES, paletteById, swatches, type PaletteId } from '../palettes'
import { useScan } from '../scan-context'
import { ancestors, formatBytes, formatCount, isAncestor, resolvePath, type Node, type SortKey } from '../tree'

export default function Browse(): ReactNode {
  const { status, tree, version, progress, rootPath, selected, select, openItem, trashItem, cancelScan } = useScan()
  const scanning = status === 'scanning'
  const [params, setParams] = useSearchParams()
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('size')
  const [leftWidth, setLeftWidth] = useState(380)
  const [paletteId, setPaletteId] = useState<string | null>(() => localStorage.getItem('mss.palette'))
  const palette = paletteById(paletteId)
  const choosePalette = (id: PaletteId): void => {
    localStorage.setItem('mss.palette', id)
    setPaletteId(id)
  }

  const focusParam = params.get('focus')
  // `version` is a dependency because deletes edit the tree in place.
  const focus = useMemo(() => (tree ? resolvePath(tree, focusParam) : null), [tree, focusParam, version])

  const zoom = useCallback(
    (node: Node) => {
      const target = node.kind === 'dir' ? node : node.parent
      if (!target || !tree) return
      setParams(target === tree.root ? {} : { focus: target.path })
    },
    [tree, setParams]
  )

  // The treemap can't show what's outside its zoomed folder: zoom out to the selection.
  useEffect(() => {
    if (focus && selected && tree) {
      if (!isAncestor(focus, selected)) zoom(selected.parent ?? selected)
    }
  }, [selected, focus, tree, zoom])

  const showMenu = useCallback(
    (node: Node, x: number, y: number) => {
      select(node)
      // Open and delete wait until the scan has finished.
      const items: MenuItem[] = [
        { label: node.kind === 'dir' ? 'Open in Finder' : 'Show in Finder', onClick: () => void openItem(node), disabled: node.kind === 'rest' || scanning },
        { label: 'Zoom In', onClick: () => zoom(node), disabled: node.kind !== 'dir' || node === focus },
        { label: 'Delete…', onClick: () => void trashItem(node), disabled: node.kind === 'rest' || !node.parent || scanning, danger: true }
      ]
      setMenu({ x, y, items })
    },
    [select, openItem, trashItem, zoom, focus, scanning]
  )

  const startDrag = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const startX = e.clientX
    const startW = leftWidth
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent): void => {
      setLeftWidth(Math.max(220, Math.min(window.innerWidth - 300, startW + ev.clientX - startX)))
    }
    const up = (): void => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }

  // Until the first results arrive (about a second), show the scan's progress.
  if (scanning && !tree) {
    return (
      <div className="scanning">
        <div className="spinner" />
        <h2>Scanning {rootPath}</h2>
        {progress && (
          <>
            <p>
              {formatCount(progress.files)} files · {formatCount(progress.dirs)} folders · {formatBytes(progress.bytes)}
            </p>
            <p className="scanning-current" title={progress.current}>
              {progress.current}
            </p>
          </>
        )}
        <button onClick={cancelScan}>Cancel</button>
      </div>
    )
  }

  if (!tree || !focus) return <Navigate to="/" replace />

  return (
    <div className="panes" style={{ gridTemplateColumns: `${leftWidth}px 5px 1fr` }}>
      <section className="pane">
        <div className="pane-bar">
          <span>Folders</span>
          <div className="segmented">
            <button className={sortKey === 'size' ? 'on' : ''} onClick={() => setSortKey('size')}>
              Size
            </button>
            <button className={sortKey === 'name' ? 'on' : ''} onClick={() => setSortKey('name')}>
              Name
            </button>
          </div>
        </div>
        <TreeView
          root={tree.root}
          version={version}
          sortKey={sortKey}
          selected={selected}
          onSelect={select}
          onActivate={zoom}
          onContextMenu={showMenu}
          onOpen={(n) => void openItem(n)}
          onTrash={(n) => void trashItem(n)}
        />
      </section>
      <div className="splitter" onPointerDown={startDrag} />
      <section className="pane">
        <div className="pane-bar breadcrumbs">
          {ancestors(focus).map((n, i, all) => (
            <span key={n.id}>
              <button className="link" onClick={() => zoom(n)} disabled={i === all.length - 1}>
                {n.parent ? n.name : n.path}
              </button>
              {i < all.length - 1 && <span className="crumb-sep">›</span>}
            </span>
          ))}
          <span className="crumb-size">{formatBytes(focus.size)}</span>
          <div className="palette-switch" role="radiogroup" aria-label="Colors">
            {PALETTES.map((p) => (
              <button
                key={p.id}
                role="radio"
                aria-checked={p.id === palette.id}
                className={p.id === palette.id ? 'on' : ''}
                title={p.name}
                onClick={() => choosePalette(p.id)}
              >
                {swatches(p).map((c) => (
                  <span key={c} className="swatch" style={{ background: c }} />
                ))}
              </button>
            ))}
          </div>
        </div>
        <Treemap
          focus={focus}
          version={version}
          selected={selected}
          palette={palette}
          onSelect={select}
          onZoom={zoom}
          onContextMenu={showMenu}
        />
      </section>
      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
    </div>
  )
}
