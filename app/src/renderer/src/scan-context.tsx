import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { ScanProgress, ScanStats } from '../../shared/types'
import { buildTree, isAncestor, removeNode, type Node, type Tree } from './tree'

export type Status = 'idle' | 'scanning' | 'done' | 'error'

interface ScanState {
  status: Status
  /** The folder being scanned or last scanned. */
  rootPath: string | null
  progress: ScanProgress | null
  tree: Tree | null
  stats: ScanStats | null
  error: string | null
  /** Bumped whenever the tree changes in place (after a delete). */
  version: number
  selected: Node | null
  notice: string | null
  select(node: Node | null): void
  startScan(path: string): Promise<void>
  pickAndScan(): Promise<void>
  cancelScan(): void
  openItem(node: Node): Promise<void>
  trashItem(node: Node): Promise<void>
  dismissNotice(): void
}

const ScanContext = createContext<ScanState | null>(null)

export function useScan(): ScanState {
  const ctx = useContext(ScanContext)
  if (!ctx) throw new Error('useScan outside ScanProvider')
  return ctx
}

export function ScanProvider({ children }: { children: ReactNode }): ReactNode {
  const navigate = useNavigate()
  const [status, setStatus] = useState<Status>('idle')
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [tree, setTree] = useState<Tree | null>(null)
  const [stats, setStats] = useState<ScanStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState<Node | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const scanSeq = useRef(0)

  useEffect(() => window.api.onProgress(setProgress), [])

  const startScan = useCallback(
    async (path: string) => {
      const seq = ++scanSeq.current
      setStatus('scanning')
      setRootPath(path)
      setProgress(null)
      setError(null)
      setNotice(null)
      navigate('/browse')
      const res = await window.api.scan(path)
      if (seq !== scanSeq.current) return // a newer scan replaced this one
      if (res.ok) {
        const t = buildTree(res.tree, res.root)
        setTree(t)
        setStats(res.stats)
        setSelected(t.root)
        setVersion((v) => v + 1)
        setStatus('done')
        navigate('/browse', { replace: true })
      } else if (res.cancelled) {
        // Back to the previous result, if there was one.
        setStatus(tree ? 'done' : 'idle')
        if (tree) setRootPath(tree.root.path)
        else navigate('/')
      } else {
        setError(res.message)
        setStatus('error')
        navigate('/')
      }
    },
    [navigate, tree]
  )

  const pickAndScan = useCallback(async () => {
    const path = await window.api.pickFolder()
    if (path) await startScan(path)
  }, [startScan])

  const cancelScan = useCallback(() => {
    void window.api.cancelScan()
  }, [])

  const openItem = useCallback(async (node: Node) => {
    if (node.kind === 'rest') return
    const err = await window.api.openInFinder(node.path)
    if (err) setNotice(err)
  }, [])

  const trashItem = useCallback(
    async (node: Node) => {
      if (!tree || node.kind === 'rest' || !node.parent) return
      const res = await window.api.moveToTrash(node.path, node.size)
      if (res.ok) {
        removeNode(tree, node)
        if (selected && isAncestor(node, selected)) setSelected(node.parent)
        setVersion((v) => v + 1)
      } else if (!res.cancelled) {
        setNotice(res.message)
      }
    },
    [tree, selected]
  )

  const value = useMemo<ScanState>(
    () => ({
      status,
      rootPath,
      progress,
      tree,
      stats,
      error,
      version,
      selected,
      notice,
      select: setSelected,
      startScan,
      pickAndScan,
      cancelScan,
      openItem,
      trashItem,
      dismissNotice: () => setNotice(null)
    }),
    [status, rootPath, progress, tree, stats, error, version, selected, notice, startScan, pickAndScan, cancelScan, openItem, trashItem]
  )

  return <ScanContext.Provider value={value}>{children}</ScanContext.Provider>
}
