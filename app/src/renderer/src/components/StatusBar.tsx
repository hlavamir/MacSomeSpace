import type { ReactNode } from 'react'
import { useScan } from '../scan-context'
import { formatBytes, formatCount } from '../tree'

export default function StatusBar(): ReactNode {
  const { status, progress, stats, tree, notice, dismissNotice } = useScan()

  let text = 'Ready'
  if (status === 'scanning') {
    text = progress
      ? `Scanning… ${formatCount(progress.files)} files · ${formatBytes(progress.bytes)}`
      : 'Scanning…'
  } else if (tree && stats) {
    const r = tree.root
    text =
      `${formatBytes(r.size)} · ${formatCount(r.files)} files · ${formatCount(r.dirs)} folders · ` +
      `scanned in ${stats.seconds.toFixed(1)} s`
    if (stats.errors) text += ` · ${formatCount(stats.errors)} unreadable`
  }

  return (
    <footer className="statusbar">
      <span>{text}</span>
      {notice && (
        <span className="notice">
          {notice}
          <button className="link" onClick={dismissNotice}>
            Dismiss
          </button>
        </span>
      )}
    </footer>
  )
}
