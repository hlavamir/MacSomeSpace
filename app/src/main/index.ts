import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, lstatSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { promisify } from 'node:util'
// Electron's own fs treats .asar files as folders, which breaks deleting apps that hold one.
import { promises as plainFs } from 'original-fs'
import type { DeleteResult, ScanResult } from '../shared/types'

let win: BrowserWindow | null = null
let scanProc: ChildProcess | null = null
/** The folder of the last finished scan. Open and delete only work inside it… */
let scanRoot: string | null = null
/** …and inside the folder being scanned right now, if any. */
let activeRoot: string | null = null

function pythonCommand(): string {
  if (process.env.MSS_PYTHON) return process.env.MSS_PYTHON
  // Apps started from Finder get a minimal PATH, so look in the usual places first.
  for (const p of ['/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3']) {
    if (existsSync(p)) return p
  }
  return 'python3'
}

/**
 * How to start the scanner. The packaged app carries a self-contained build of it
 * (made by build.command with PyInstaller) in Contents/Resources/scanner; in
 * development it runs backend/scanner.py with the system's Python.
 */
function scannerCommand(): { cmd: string; args: string[] } {
  if (app.isPackaged) {
    const bundled = join(process.resourcesPath, 'scanner', 'scanner')
    if (existsSync(bundled)) return { cmd: bundled, args: [] }
  }
  return { cmd: pythonCommand(), args: ['-I', '-u', join(app.getAppPath(), 'backend', 'scanner.py')] }
}

function isInside(root: string, p: string): boolean {
  const rel = relative(root, p)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..')
}

/** The scanned (or being scanned) folder that `p` is in or, with `orRoot`, is. */
function inScannedFolder(p: string, orRoot = false): boolean {
  return [scanRoot, activeRoot].some((root) => root !== null && (isInside(root, p) || (orRoot && p === root)))
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 760,
    minHeight: 480,
    title: 'MacSomeSpace',
    backgroundColor: '#16171a',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => {
    win = null
  })
  // Links never open inside the app window.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function stopScan(): void {
  if (scanProc && scanProc.exitCode === null) scanProc.kill('SIGTERM')
  scanProc = null
  activeRoot = null
}

ipcMain.handle('dialog:pickFolder', async () => {
  const opts: Electron.OpenDialogOptions = {
    title: 'Choose a folder to analyze',
    properties: ['openDirectory', 'showHiddenFiles'],
    defaultPath: scanRoot ?? homedir()
  }
  const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
  return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
})

ipcMain.handle('app:homeDir', () => homedir())

ipcMain.handle('scan:start', (event, path: unknown): Promise<ScanResult> => {
  stopScan()
  if (typeof path !== 'string' || !isAbsolute(path)) {
    return Promise.resolve({ ok: false, cancelled: false, message: 'Not an absolute path.' })
  }
  return new Promise((resolve) => {
    const scanner = scannerCommand()
    const proc = spawn(scanner.cmd, [...scanner.args, 'scan', path], {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    scanProc = proc
    activeRoot = path
    let buffer = ''
    let stderr = ''
    let result: ScanResult | null = null

    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => {
      buffer += chunk
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line) continue
        let msg: { type: string; [k: string]: unknown }
        try {
          msg = JSON.parse(line)
        } catch {
          continue
        }
        if (msg.type === 'progress' || msg.type === 'partial') {
          // Only the scan that is still current reports; a replaced one is being stopped.
          if (scanProc === proc && !event.sender.isDestroyed()) event.sender.send(`scan:${msg.type}`, msg)
        } else if (msg.type === 'result') {
          result = { ok: true, root: path, tree: msg.tree as never, stats: msg.stats as never }
        } else if (msg.type === 'error') {
          result = { ok: false, cancelled: false, message: String(msg.message) }
        }
      }
    })
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-4000)
    })
    proc.on('error', (err) => {
      if (scanProc === proc) stopScan()
      resolve({ ok: false, cancelled: false, message: `Could not start the scanner (${scanner.cmd}): ${err.message}` })
    })
    proc.on('close', (code, signal) => {
      const wasCurrent = scanProc === proc
      if (wasCurrent) stopScan()
      if (result) {
        if (result.ok) scanRoot = path
        resolve(result)
      } else if (signal || !wasCurrent) {
        resolve({ ok: false, cancelled: true, message: 'Scan cancelled.' })
      } else {
        resolve({ ok: false, cancelled: false, message: stderr.trim() || `Scanner exited with code ${code}.` })
      }
    })
  })
})

ipcMain.handle('scan:cancel', () => stopScan())

ipcMain.handle('fs:open', async (_e, path: unknown) => {
  if (typeof path !== 'string' || !inScannedFolder(path, true)) {
    return 'That item is outside the scanned folder.'
  }
  if (!existsSync(path)) return 'That item no longer exists.'
  if (statSync(path).isDirectory()) {
    const err = await shell.openPath(path)
    return err || null
  }
  shell.showItemInFolder(path)
  return null
})

const failed = (message: string): DeleteResult => ({ ok: false, cancelled: false, message })

/** Checks that apply to both ways of deleting; null when all is well. */
function deleteProblem(path: unknown): string | null {
  if (typeof path !== 'string' || !inScannedFolder(path)) return 'Only items inside the scanned folder can be deleted.'
  // lstat, so a link whose target is gone still counts as existing.
  if (!lstatSync(path, { throwIfNoEntry: false })) return 'That item no longer exists.'
  return null
}

async function confirmDelete(path: string, size: unknown, button: string, question: string, note: string): Promise<boolean> {
  const sizeText = typeof size === 'number' ? ` (${formatBytes(size)})` : ''
  const growing = activeRoot !== null && isInside(activeRoot, path)
  const opts: Electron.MessageBoxOptions = {
    type: 'warning',
    buttons: [button, 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: question,
    detail: `${path}${sizeText}${growing ? '\n\nThe scan is still running, so it may be bigger than shown.' : ''}\n\n${note}`
  }
  const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
  return response === 0
}

const nameOf = (path: string): string => path.split(sep).pop() ?? path

ipcMain.handle('fs:trash', async (_e, path: string, size: unknown): Promise<DeleteResult> => {
  const problem = deleteProblem(path)
  if (problem) return failed(problem)
  const note = 'You can put it back from the Trash until you empty it.'
  if (!(await confirmDelete(path, size, 'Move to Trash', `Move “${nameOf(path)}” to the Trash?`, note))) {
    return { ok: false, cancelled: true, message: 'Cancelled.' }
  }
  try {
    await shell.trashItem(path)
    return { ok: true }
  } catch (err) {
    return failed((err as Error).message)
  }
})

/** Where disks and network shares are connected, as `mount` lists them. */
async function mountPoints(): Promise<string[]> {
  const { stdout } = await promisify(execFile)('/sbin/mount')
  return stdout.split('\n').flatMap((line) => / on (\/.*) \([^()]*\)$/.exec(line)?.[1] ?? [])
}

/** Extra checks for what can't be undone: nothing that would take a disk or the home folder along. */
async function permanentDeleteProblem(path: string): Promise<string | null> {
  // The same folder can have two paths: through a link, or under the data volume.
  const plain = (p: string): string => p.normalize('NFC').replace(/^\/System\/Volumes\/Data(?=\/)/, '')
  const real = join(await plainFs.realpath(dirname(path)), basename(path)).normalize('NFC')
  const holds = (p: string): boolean =>
    [real, plain(real)].some((t) => [p.normalize('NFC'), plain(p)].some((q) => q === t || isInside(t, q)))
  if (holds(await plainFs.realpath(homedir()))) return 'That would delete your home folder, so MacSomeSpace won’t do it.'
  const mounted = (await mountPoints()).find(holds)
  if (mounted === undefined) return null
  return `A disk or network share is connected at ${mounted}. Eject it first, or everything on it would be deleted too.`
}

const REASONS: Record<string, string> = {
  EACCES: 'you don’t have permission',
  EPERM: 'macOS doesn’t allow it, or an item is locked',
  EROFS: 'the disk is read-only',
  EBUSY: 'an item is in use',
  ENOTEMPTY: 'something is still adding files to it'
}

ipcMain.handle('fs:delete', async (event, path: string, size: unknown): Promise<DeleteResult> => {
  const problem =
    deleteProblem(path) ??
    (await permanentDeleteProblem(path).catch((err: Error) => `Couldn’t check that this is safe to delete: ${err.message}`))
  if (problem) return failed(problem)
  const note = 'It won’t go to the Trash. You can’t undo this.'
  if (!(await confirmDelete(path, size, 'Delete Permanently', `Permanently delete “${nameOf(path)}”?`, note))) {
    return { ok: false, cancelled: true, message: 'Cancelled.' }
  }
  if (!event.sender.isDestroyed()) event.sender.send('fs:deleting', path)
  try {
    // Links are removed, not followed. Network disks can be slow to let go of files: retry.
    await plainFs.rm(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
    return { ok: true }
  } catch (err) {
    const { code, message } = err as NodeJS.ErrnoException
    const reason = REASONS[code ?? ''] ?? message
    return failed(`“${nameOf(path)}” couldn’t be deleted completely: ${reason}. Rescan to see what’s left.`)
  }
})

function formatBytes(n: number): string {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000
    i++
  }
  return i === 0 ? `${n} bytes` : `${n.toFixed(n < 10 ? 1 : 0)} ${units[i]}`
}

app.whenReady().then(() => {
  // The packaged app gets its icon from the bundle; in development, set it here.
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'resources', 'icon.png'))
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  stopScan()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', stopScan)
