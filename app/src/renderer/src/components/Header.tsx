import { useLayoutEffect, useState, type ReactNode } from 'react'
import type { ScanProgress } from '../../../shared/types'
import { useScan, whyNotDelete } from '../scan-context'
import { formatBytes } from '../tree'

/**
 * Roughly how much of the scan is done. An earlier scan of the folder says how many
 * files to expect; without one, it's the scanner's own estimate.
 */
export function scanShare(progress: ScanProgress | null, expected: number | null): number {
  if (!progress) return 0
  return expected ? Math.min(progress.files / expected, 0.99) : progress.share
}

/** The progress bar along the bottom of the header. When the scan ends it fills and fades. */
function ScanBar(): ReactNode {
  const { status, progress, expectedFiles, finished } = useScan()
  const scanning = status === 'scanning'
  const [finishing, setFinishing] = useState(false)

  // Only a finished scan fills the bar; a cancelled one just disappears.
  // A layout effect, so the bar isn't gone for a frame in between.
  useLayoutEffect(() => {
    if (finished === 0) return undefined
    setFinishing(true)
    const t = setTimeout(() => setFinishing(false), 700)
    return () => clearTimeout(t)
  }, [finished])

  if (!scanning && !finishing) return null
  const share = scanning ? scanShare(progress, expectedFiles) : 1
  return (
    <div
      className={`scan-bar${scanning ? '' : ' finishing'}`}
      role="progressbar"
      aria-label="Scanning"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
    >
      <div className="scan-bar-fill" style={{ transform: `scaleX(${share})` }} />
    </div>
  )
}

export default function Header(): ReactNode {
  const { status, rootPath, tree, selected, deleting, pickAndScan, startScan, cancelScan, openItem, deleteItem } = useScan()
  const scanning = status === 'scanning'
  const noDelete = deleting ? 'Something is being deleted right now.' : selected ? whyNotDelete(selected) : null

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
      {tree && selected && (
        <div className="header-group">
          <span className="header-selected" title={selected.path}>
            {selected.name} · {formatBytes(selected.size)}
          </span>
          <button onClick={() => void openItem(selected)}>Open in Finder</button>
          <button onClick={() => void deleteItem(selected, false)} disabled={noDelete !== null} title={noDelete ?? undefined}>
            Move to Trash
          </button>
          <button
            className="danger"
            onClick={() => void deleteItem(selected, true)}
            disabled={noDelete !== null}
            title={noDelete ?? 'Delete without the Trash, for disks that have none, such as network drives'}
          >
            Delete Permanently…
          </button>
        </div>
      )}
      <ScanBar />
    </header>
  )
}
