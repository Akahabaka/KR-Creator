import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Bridge } from '../core/api.ts'

const bridge: Bridge = {
  call: (async (name: string, ...args: unknown[]) => {
    const r = (await ipcRenderer.invoke('call', name, args)) as { value?: unknown; error?: string }
    if (r.error !== undefined) throw new Error(r.error)
    return r.value
  }) as Bridge['call'],
  on: (name, fn) => {
    const h = (_: unknown, ...data: unknown[]) => (fn as (d: unknown) => void)(data[0])
    ipcRenderer.on(name, h)
    return () => ipcRenderer.off(name, h)
  },
  pathOf: (file) => webUtils.getPathForFile(file),
  ready: (state) => ipcRenderer.send('leaving', state),
}
contextBridge.exposeInMainWorld('krc', bridge)
