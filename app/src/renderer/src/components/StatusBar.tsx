import type { ReactNode } from 'react'
import { useScan } from '../scan-context'
import { formatBytes, formatCount } from '../tree'
import { scanShare } from './Header'

export default function StatusBar(): ReactNode {
  const { status, progress, expectedFiles, stats, tree, notice, dismissNotice } = useScan()

  let text = 'Ready'
  if (status === 'scanning') {
    const share = scanShare(progress?.files, expectedFiles)
    text = progress
      ? `Scanning… ${formatCount(progress.files)} files · ${formatBytes(progress.bytes)}`
      : 'Scanning…'
    if (share !== null) text += ` · about ${Math.round(share * 100)}%`
  } else if (tree && stats) {
    const r = tree.root
    text =
      `${formatBytes(r.size)} · ${formatCount(r.files)} files · ${formatCount(r.dirs)} folders · ` +
      `scanned in ${stats.seconds.toFixed(1)} s`
    if (stats.errors) text += ` · ${formatCount(stats.errors)} unreadable`
  }

  return (
    <footer className="statusbar">
      <span className="status-text">{text}</span>
      <span className="status-right">
        {notice && (
          <span className="notice">
            {notice}
            <button className="link" onClick={dismissNotice}>
              Dismiss
            </button>
          </span>
        )}
        <span className="version" title="MacSomeSpace version">
          v{__APP_VERSION__}
        </span>
      </span>
    </footer>
  )
}
