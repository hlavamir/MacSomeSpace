import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { Api, ScanPartial, ScanProgress } from '../shared/types'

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
  onPartial: (listener) => {
    const handler = (_e: IpcRendererEvent, p: ScanPartial): void => listener(p)
    ipcRenderer.on('scan:partial', handler)
    return () => ipcRenderer.removeListener('scan:partial', handler)
  },
  openInFinder: (path) => ipcRenderer.invoke('fs:open', path),
  moveToTrash: (path, size) => ipcRenderer.invoke('fs:trash', path, size),
  deletePermanently: (path, size) => ipcRenderer.invoke('fs:delete', path, size),
  onDeleting: (listener) => {
    const handler = (_e: IpcRendererEvent, path: string): void => listener(path)
    ipcRenderer.on('fs:deleting', handler)
    return () => ipcRenderer.removeListener('fs:deleting', handler)
  }
}

contextBridge.exposeInMainWorld('api', api)
