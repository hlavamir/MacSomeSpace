// Types shared by the Electron main process, the preload bridge and the UI.

/** One item as the Python scanner reports it. */
export interface RawNode {
  name: string
  size: number
  kind: 'dir' | 'file' | 'rest'
  files: number
  dirs: number
  children?: RawNode[]
}

export interface ScanStats {
  files: number
  dirs: number
  bytes: number
  errors: number
  seconds: number
}

export interface ScanProgress {
  files: number
  dirs: number
  bytes: number
  /** The scanner's rough estimate of how much is done (0–0.99). */
  share: number
  current: string
}

/** What has been found so far, sent every few seconds while a scan runs. */
export interface ScanPartial {
  tree: RawNode
  stats: ScanStats
}

export type ScanResult =
  | { ok: true; root: string; tree: RawNode; stats: ScanStats }
  | { ok: false; cancelled: boolean; message: string }

export type DeleteResult = { ok: true } | { ok: false; cancelled: boolean; message: string }

/** What the preload script exposes to the UI as `window.api`. */
export interface Api {
  pickFolder(): Promise<string | null>
  homeDir(): Promise<string>
  scan(path: string): Promise<ScanResult>
  cancelScan(): Promise<void>
  onProgress(listener: (p: ScanProgress) => void): () => void
  onPartial(listener: (p: ScanPartial) => void): () => void
  openInFinder(path: string): Promise<string | null>
  moveToTrash(path: string, size: number): Promise<DeleteResult>
  deletePermanently(path: string, size: number): Promise<DeleteResult>
  /** Called when a permanent delete was confirmed and starts. */
  onDeleting(listener: (path: string) => void): () => void
}
