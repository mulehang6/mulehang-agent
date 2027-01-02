import { contextBridge, ipcRenderer } from 'electron'
import {
  settingsChannel,
  type SettingsApi,
  channel,
  control,
  restore,
  events,
  type Desktop,
  type Event,
} from '@mulehang/contracts'

/** Never pass IPC events or arbitrary channel names to web content. */
const desktop: Desktop = {
  settings: (handle, resources) =>
    ipcRenderer.invoke(settingsChannel, { kind: 'show', handle, resources }),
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
if (location.hash === '#settings') {
  const preferences: SettingsApi = {
    read: () => ipcRenderer.invoke(settingsChannel, { kind: 'read' }),
    update: (value) => ipcRenderer.invoke(settingsChannel, { kind: 'update', value }),
  }
  contextBridge.exposeInMainWorld('preferences', preferences)
} else contextBridge.exposeInMainWorld('mulehang', desktop)
