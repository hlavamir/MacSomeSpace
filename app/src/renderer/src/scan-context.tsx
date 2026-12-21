import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { ScanProgress, ScanStats } from '../../shared/types'
import { buildTree, isAncestor, removeNode, resolvePath, type Node, type Tree } from './tree'

export type Status = 'idle' | 'scanning' | 'done' | 'error'

interface ScanState {
  status: Status
  /** The folder being scanned or last scanned. */
  rootPath: string | null
  progress: ScanProgress | null
  /**
   * How many files the running scan should find, from an earlier scan of the
   * same folder; null when unknown (then progress can't be shown as a share).
   */
  expectedFiles: number | null
  /** The last result, or while scanning, what has been found so far. */
  tree: Tree | null
  stats: ScanStats | null
  error: string | null
  /** Bumped whenever the tree changes: a new snapshot, or a delete. */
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

/** File counts of recent scans by folder, kept between launches for the progress bar. */
const HISTORY_KEY = 'mss.scanHistory'
const HISTORY_MAX = 40

function readHistory(): Record<string, number> {
  try {
    const h = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '{}')
    return h && typeof h === 'object' ? h : {}
  } catch {
    return {}
  }
}

function remember(path: string, files: number): void {
  const h = readHistory()
  delete h[path]
  h[path] = files
  const keys = Object.keys(h)
  for (const k of keys.slice(0, Math.max(0, keys.length - HISTORY_MAX))) delete h[k]
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h))
}

/** The same item in a rebuilt tree, or the nearest folder above it that exists there. */
function carry(tree: Tree, node: Node | null): Node {
  if (!node) return tree.root
  const path = node.kind === 'rest' ? node.parent?.path ?? null : node.path
  return resolvePath(tree, path)
}

export function ScanProvider({ children }: { children: ReactNode }): ReactNode {
  const navigate = useNavigate()
  const [status, setStatus] = useState<Status>('idle')
  const [rootPath, setRootPath] = useState<string | null>(null)
  const [progress, setProgress] = useState<ScanProgress | null>(null)
  const [expectedFiles, setExpectedFiles] = useState<number | null>(null)
  const [tree, setTree] = useState<Tree | null>(null)
  const [stats, setStats] = useState<ScanStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState<Node | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const scanSeq = useRef(0)
  /** The running scan's number, or 0 when none is running. */
  const activeScan = useRef(0)
  /** The last finished result, to go back to if a scan is cancelled. */
  const lastResult = useRef<{ tree: Tree; stats: ScanStats } | null>(null)

  useEffect(() => window.api.onProgress(setProgress), [])

  // While scanning, show what has been found so far, keeping the selection.
  useEffect(
    () =>
      window.api.onPartial((p) => {
        if (activeScan.current === 0 || activeScan.current !== scanSeq.current) return
        const t = buildTree(p.tree, p.tree.name)
        setTree(t)
        setStats(p.stats)
        setSelected((prev) => carry(t, prev))
        setVersion((v) => v + 1)
      }),
    []
  )

  const startScan = useCallback(
    async (path: string) => {
      const seq = ++scanSeq.current
      activeScan.current = seq
      // Expect as many files as last time: from the tree on screen if it has
      // this folder, otherwise from an earlier launch.
      const known = lastResult.current?.tree.byPath.get(path)
      setExpectedFiles(known && known.kind === 'dir' ? known.files : (readHistory()[path] ?? null))
      setStatus('scanning')
      setRootPath(path)
      setProgress(null)
      setTree(null)
      setError(null)
      setNotice(null)
      navigate('/browse')
      const res = await window.api.scan(path)
      if (seq !== scanSeq.current) return // a newer scan replaced this one
      activeScan.current = 0
      if (res.ok) {
        const t = buildTree(res.tree, res.root)
        lastResult.current = { tree: t, stats: res.stats }
        remember(res.root, t.root.files)
        setTree(t)
        setStats(res.stats)
        setSelected((prev) => carry(t, prev))
        setVersion((v) => v + 1)
        setStatus('done')
      } else if (res.cancelled) {
        // Back to the previous result, if there was one.
        const last = lastResult.current
        setTree(last?.tree ?? null)
        setStats(last?.stats ?? null)
        setSelected(last ? last.tree.root : null)
        setVersion((v) => v + 1)
        setStatus(last ? 'done' : 'idle')
        if (last) {
          setRootPath(last.tree.root.path)
          navigate('/browse', { replace: true })
        } else {
          navigate('/')
        }
      } else {
        setError(res.message)
        setStatus('error')
        setTree(null)
        navigate('/')
      }
    },
    [navigate]
  )

  const pickAndScan = useCallback(async () => {
    const path = await window.api.pickFolder()
    if (path) await startScan(path)
  }, [startScan])

  const cancelScan = useCallback(() => {
    void window.api.cancelScan()
  }, [])

  // Open and delete wait for the scan to finish: until then the tree is incomplete
  // and the main process doesn't yet accept paths inside the new folder.
  const openItem = useCallback(
    async (node: Node) => {
      if (node.kind === 'rest' || status !== 'done') return
      const err = await window.api.openInFinder(node.path)
      if (err) setNotice(err)
    },
    [status]
  )

  const trashItem = useCallback(
    async (node: Node) => {
      if (!tree || status !== 'done' || node.kind === 'rest' || !node.parent) return
      const res = await window.api.moveToTrash(node.path, node.size)
      if (res.ok) {
        removeNode(tree, node)
        if (selected && isAncestor(node, selected)) setSelected(node.parent)
        setVersion((v) => v + 1)
      } else if (!res.cancelled) {
        setNotice(res.message)
      }
    },
    [tree, status, selected]
  )

  const value = useMemo<ScanState>(
    () => ({
      status,
      rootPath,
      progress,
      expectedFiles,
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
    [status, rootPath, progress, expectedFiles, tree, stats, error, version, selected, notice, startScan, pickAndScan, cancelScan, openItem, trashItem]
  )

  return <ScanContext.Provider value={value}>{children}</ScanContext.Provider>
}
