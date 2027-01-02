import { BrowserWindow, ipcMain } from 'electron'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { settingsChannel, settingsRequest, type SettingsInfo } from '@mulehang/contracts'
import type { Host } from './host.ts'

/** A single native modal with its own preload capabilities. Never send session transcripts to settings. */
export function installSettings(host: Host, page: string) {
  let popup: BrowserWindow | undefined
  let showResources = false
  let handle: string | undefined
  const url = pathToFileURL(page).href
  function info(): SettingsInfo {
    const { group, light, compact } = host.state.prefs
    const live = handle ? host.state.live[handle] : undefined
    return {
      showResources,
      appearance: { group, light, compact },
      title: live?.title ?? host.index.get(handle ?? '')?.row.title,
      resources: live?.resources ?? [],
      models: live?.models ?? [],
      model: live?.model,
    }
  }
  ipcMain.handle(settingsChannel, async (e, payload: unknown) => {
    const action = settingsRequest.parse(payload)
    const opening = action.kind === 'show'
    const owner = opening ? host.win : popup
    if (
      !owner ||
      owner.isDestroyed() ||
      e.sender !== owner.webContents ||
      e.senderFrame !== owner.webContents.mainFrame ||
      e.senderFrame.url !== url + (opening ? '' : '#settings')
    )
      throw Error('INVALID_REQUEST')
    if (action.kind === 'show') {
      if (popup) {
        popup.focus()
        return
      }
      handle = action.handle
      showResources = !!action.resources
      const child = new BrowserWindow({
        parent: host.win,
        modal: true,
        title: '设置',
        width: 740,
        height: 516,
        minWidth: 610,
        minHeight: 420,
        show: false,
        autoHideMenuBar: true,
        maximizable: false,
        fullscreenable: false,
        backgroundColor: host.state.prefs.light ? '#fdfdfd' : '#000000',
        webPreferences: {
          preload: join(__dirname, 'preload.cjs'),
          sandbox: true,
          nodeIntegration: false,
          contextIsolation: true,
        },
      })
      popup = child
      child.setMenu(null)
      child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
      child.webContents.on('will-navigate', (event) => event.preventDefault())
      child.once('closed', () => {
        popup = undefined
        handle = undefined
      })
      child.once('ready-to-show', () => {
        if (!child.isDestroyed()) child.show()
      })
      try {
        await child.loadFile(page, { hash: 'settings' })
      } catch (error) {
        child.destroy()
        throw error
      }
      return
    }
    if (action.kind === 'update') {
      await host.act({ kind: 'prefs', ...action.value, width: host.state.prefs.width })
      host.send({ type: 'preferences', prefs: host.state.prefs })
    }
    return info()
  })
  host.win.once('closed', () => ipcMain.removeHandler(settingsChannel))
}
