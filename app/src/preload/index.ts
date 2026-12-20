import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, ScanProgress } from '../shared/types'

const api: Api = {
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  homeDir: () => ipcRenderer.invoke('app:homeDir'),
  scan: (path) => ipcRenderer.invoke('scan:start', path),
  cancelScan: () => ipcRenderer.invoke('scan:cancel'),
  onProgress: (listener) => {
    const handler = (_e: IpcRendererEvent, p: ScanProgress): void => listener(p)
    ipcRenderer.on('scan:progress', handler)
    return () => ipcRenderer.removeListener('scan:progress', handler)
  },
  openInFinder: (path) => ipcRenderer.invoke('fs:open', path),
  moveToTrash: (path, size) => ipcRenderer.invoke('fs:trash', path, size)
}

contextBridge.exposeInMainWorld('api', api)
