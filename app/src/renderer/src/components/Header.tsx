import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useScan } from '../scan-context'
import { formatBytes } from '../tree'

/** Share of the scan done, when a file count to expect is known (never quite 1 until the end). */
export function scanShare(files: number | undefined, expected: number | null): number | null {
  if (!expected || files === undefined) return null
  return Math.min(files / expected, 0.99)
}

/**
 * A thin line along the bottom of the header while a scan runs. It fills up
 * when the folder was scanned before (so the file count to expect is known);
 * otherwise a short segment sweeps across. When the scan ends it fills and fades.
 */
function ScanLine(): ReactNode {
  const { status, progress, expectedFiles } = useScan()
  const scanning = status === 'scanning'
  const [finishing, setFinishing] = useState(false)
  const wasScanning = useRef(false)

  useEffect(() => {
    // Only a finished scan fills the line; a cancelled one just disappears.
    if (wasScanning.current && !scanning && status === 'done') {
      setFinishing(true)
      const t = setTimeout(() => setFinishing(false), 700)
      wasScanning.current = false
      return () => clearTimeout(t)
    }
    wasScanning.current = scanning
    return undefined
  }, [scanning, status])

  if (!scanning && !finishing) return null
  const share = scanning ? scanShare(progress?.files, expectedFiles) : 1
  return (
    <div className={`scan-line${finishing ? ' finishing' : ''}`} role="progressbar" aria-label="Scanning"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={share === null ? undefined : Math.round(share * 100)}>
      {share === null ? (
        <div className="scan-line-sweep" />
      ) : (
        <div className="scan-line-fill" style={{ transform: `scaleX(${share})` }} />
      )}
    </div>
  )
}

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
      <ScanLine />
    </header>
  )
}
