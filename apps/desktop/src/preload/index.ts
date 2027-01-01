import { contextBridge, ipcRenderer } from 'electron'
import { channel, control, restore, events, type Desktop, type Event } from '@mulehang/contracts'

/** Never pass IPC events or arbitrary channel names to web content. */
const desktop: Desktop = {
  act: (action) => ipcRenderer.invoke(control, action),
  restore: () => ipcRenderer.invoke(restore),
  watch(cb) {
    const listener = (_: unknown, event: Event) => cb(event)
    ipcRenderer.on(events, listener)
    return () => {
      ipcRenderer.off(events, listener)
    }
  },
  list: (source) => ipcRenderer.invoke(channel, { v: 1, op: 'list', source }),
  open: (handle) => ipcRenderer.invoke(channel, { v: 1, op: 'open', handle }),
}
contextBridge.exposeInMainWorld('mulehang', desktop)
