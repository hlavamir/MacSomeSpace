import type { ReactNode } from 'react'
import { useScan } from '../scan-context'
import { formatBytes } from '../tree'

export default function Header(): ReactNode {
  const { status, rootPath, selected, pickAndScan, startScan, cancelScan, openItem, trashItem } = useScan()
  const scanning = status === 'scanning'
  const canAct = status === 'done' && selected && selected.kind !== 'rest'

  return (
    <header className="header">
      <div className="header-group">
        <button className="primary" onClick={() => void pickAndScan()} disabled={scanning}>
          Choose Folder…
        </button>
        {rootPath && (
          <span className="header-path" title={rootPath}>
            {rootPath}
          </span>
        )}
        {scanning ? (
          <button onClick={cancelScan}>Cancel</button>
        ) : (
          rootPath && (
            <button onClick={() => void startScan(rootPath)} title="Scan this folder again">
              Rescan
            </button>
          )
        )}
      </div>
      <div className="header-spacer" />
      {canAct && (
        <div className="header-group">
          <span className="header-selected" title={selected.path}>
            {selected.name} · {formatBytes(selected.size)}
          </span>
          <button onClick={() => void openItem(selected)}>Open in Finder</button>
          <button className="danger" onClick={() => void trashItem(selected)} disabled={!selected.parent}>
            Delete
          </button>
        </div>
      )}
    </header>
  )
}
