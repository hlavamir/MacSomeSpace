import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import type { ScanProgress, ScanStats } from '../../shared/types'
import { buildTree, removeNode, resolvePath, type Node, type Tree } from './tree'

export type Status = 'idle' | 'scanning' | 'done' | 'error'

/** A message in the status bar. */
export interface Notice {
  text: string
  /** Couldn't be moved to the Trash: offer to delete it permanently instead. */
  untrashable?: Node
}

interface ScanState {
  status: Status
  /** The folder being scanned or last scanned. */
  rootPath: string | null
  progress: ScanProgress | null
  /**
   * How many files the running scan should find, from an earlier scan of the
   * same folder; null when unknown (then the scanner's rough estimate is used).
   */
  expectedFiles: number | null
  /** The last result, or while scanning, what has been found so far. */
  tree: Tree | null
  stats: ScanStats | null
  error: string | null
  /** Bumped whenever the tree changes: a new snapshot, or a delete. */
  version: number
  /** How many scans have run to the end (not cancelled or failed). */
  finished: number
  selected: Node | null
  notice: Notice | null
  /** Name of the item being deleted permanently, which can take a while on a network disk. */
  deleting: string | null
  select(node: Node | null): void
  startScan(path: string): Promise<void>
  pickAndScan(): Promise<void>
  cancelScan(): void
  openItem(node: Node): Promise<void>
  /** Moves to the Trash, or with `permanently` deletes for good. Asks first either way. */
  deleteItem(node: Node, permanently: boolean): Promise<void>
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

function removePath(tree: Tree, path: string): void {
  const node = tree.byPath.get(path)
  if (node) removeNode(tree, node)
}

/** Why an item can't be deleted, in words for a tooltip; null when it can. */
export function whyNotDelete(node: Node): string | null {
  if (node.kind === 'rest') return 'These are many small items. Open their folder in Finder to delete them there.'
  if (!node.parent) return 'This is the folder you scanned. Select something inside it to delete.'
  return null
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
  const [finished, setFinished] = useState(0)
  const [selected, setSelected] = useState<Node | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const scanSeq = useRef(0)
  /** The running scan's number, or 0 when none is running. */
  const activeScan = useRef(0)
  /** The last finished result, to go back to if a scan is cancelled. */
  const lastResult = useRef<{ tree: Tree; stats: ScanStats } | null>(null)
  /** The tree on screen, for work that outlives a render (a delete's confirmation). */
  const shown = useRef<Tree | null>(null)
  /** Deleted during this scan: snapshots may still include what was counted before. */
  const deleted = useRef<string[]>([])

  const show = useCallback((t: Tree | null) => {
    if (t) for (const path of deleted.current) removePath(t, path)
    shown.current = t
    setTree(t)
  }, [])

  useEffect(() => window.api.onProgress(setProgress), [])
  useEffect(() => window.api.onDeleting((path) => setDeleting(path.slice(path.lastIndexOf('/') + 1))), [])

  // While scanning, show what has been found so far, keeping the selection.
  useEffect(
    () =>
      window.api.onPartial((p) => {
        if (activeScan.current === 0 || activeScan.current !== scanSeq.current) return
        const t = buildTree(p.tree, p.tree.name)
        show(t)
        setStats(p.stats)
        setSelected((prev) => carry(t, prev))
        setVersion((v) => v + 1)
      }),
    [show]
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
      deleted.current = []
      show(null)
      setError(null)
      setNotice(null)
      navigate('/browse')
      const res = await window.api.scan(path)
      if (seq !== scanSeq.current) return // a newer scan replaced this one
      activeScan.current = 0
      if (res.ok) {
        const t = buildTree(res.tree, res.root)
        lastResult.current = { tree: t, stats: res.stats }
        show(t)
        remember(res.root, t.root.files)
        setFinished((n) => n + 1)
        setStats(res.stats)
        setSelected((prev) => carry(t, prev))
        setVersion((v) => v + 1)
        setStatus('done')
      } else if (res.cancelled) {
        // Back to the previous result, if there was one.
        const last = lastResult.current
        show(last?.tree ?? null)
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
        show(null)
        navigate('/')
      }
    },
    [navigate, show]
  )

  const pickAndScan = useCallback(async () => {
    const path = await window.api.pickFolder()
    if (path) await startScan(path)
  }, [startScan])

  const cancelScan = useCallback(() => {
    void window.api.cancelScan()
  }, [])

  const openItem = useCallback(async (node: Node) => {
    // "N smaller items" isn't one thing on disk: open the folder they are in.
    const target = node.kind === 'rest' ? node.parent : node
    if (!target) return
    const err = await window.api.openInFinder(target.path)
    if (err) setNotice({ text: err })
  }, [])

  const deleteBusy = useRef(false)
  const deleteItem = useCallback(async (node: Node, permanently: boolean) => {
    if (whyNotDelete(node) || deleteBusy.current) return
    deleteBusy.current = true
    setNotice(null)
    const res = await (permanently ? window.api.deletePermanently : window.api.moveToTrash)(node.path, node.size).finally(() => {
      deleteBusy.current = false
      setDeleting(null)
    })
    if (!res.ok) {
      if (!res.cancelled) setNotice({ text: res.message, untrashable: permanently ? undefined : node })
      return
    }
    // While the confirmation was open, a snapshot may have replaced the tree.
    if (activeScan.current !== 0) deleted.current.push(node.path)
    if (lastResult.current) removePath(lastResult.current.tree, node.path)
    const t = shown.current
    if (!t) return
    removePath(t, node.path)
    setSelected((prev) => carry(t, prev))
    setVersion((v) => v + 1)
  }, [])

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
      finished,
      selected,
      notice,
      deleting,
      select: setSelected,
      startScan,
      pickAndScan,
      cancelScan,
      openItem,
      deleteItem,
      dismissNotice: () => setNotice(null)
    }),
    [status, rootPath, progress, expectedFiles, tree, stats, error, version, finished, selected, notice, deleting, startScan, pickAndScan, cancelScan, openItem, deleteItem]
  )

  return <ScanContext.Provider value={value}>{children}</ScanContext.Provider>
}
