import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, utilityProcess } from 'electron'
import { installSettings } from './settings.ts'
import { Host, workerPath } from './host.ts'
import { control, restore, channel, isRequest, type Snapshot } from '@mulehang/contracts'
import type { Candidate } from '@mulehang/pi-runtime'
import type { Query } from './worker.ts'

const page = join(__dirname, 'index.html')
const workers = new Set<Electron.UtilityProcess>()

/** Keep Pi and expensive directory scans outside Electron's UI process. */
function run(input: Query & { op: 'list' }): Promise<Candidate[]>
function run(input: Query & { op: 'open' }): Promise<Snapshot & { trust?: boolean | null }>
function run(input: Query) {
  return new Promise((resolve, reject) => {
    const path = workerPath()
    const worker = utilityProcess.fork(path, [], { stdio: 'ignore', serviceName: 'Pi session reader' })
    workers.add(worker)
    const timer = setTimeout(() => worker.kill(), 60000)
    worker.once('exit', () => {
      clearTimeout(timer)
      workers.delete(worker)
      reject(new Error('WORKER_EXITED'))
    })
    worker.once('message', (response) => {
      if (response?.ok) resolve(response.value)
      else reject(new Error('READ_FAILED'))
      worker.kill()
    })
    worker.postMessage(input)
  })
}

/** Only the native picker can expand the set of paths accessible to the renderer. */
async function start() {
  const win = new BrowserWindow({
    width: 1220,
    height: 810,
    minWidth: 760,
    minHeight: 480,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  const host = new Host(win)
  installSettings(host, page)
  const sweep = setInterval(() => host.suspendIdle(), 60000)
  win.once('closed', () => clearInterval(sweep))
  const verify = (event: Electron.IpcMainInvokeEvent) => {
    if (
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== pathToFileURL(page).href
    )
      throw Error('INVALID_REQUEST')
  }
  ipcMain.handle(restore, (event) => {
    verify(event)
    return host.state
  })
  ipcMain.handle(control, async (event, data) => {
    verify(event)
    try {
      return await host.act(data)
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      return {
        error:
          /^(BUSY|STALE_SESSION|EXTERNAL_CHANGE|STALE_APPROVAL|CONFLICT|OUTSIDE|TOO_MANY|UNSUPPORTED|WORKER_EXITED)$/.test(
            message,
          ) || /^[\u4e00-\u9fa5]/.test(message)
            ? message
            : '无法执行操作，请检查工作区和 Pi 配置',
      }
    }
  })
  win.on('focus', () => host.verify())
  let closing = false
  win.on('close', (e) => {
    if (!closing) {
      e.preventDefault()
      closing = true
      void host.close().finally(() => win.destroy())
    }
  })
  let listing = false
  ipcMain.handle(channel, async (event, request: unknown) => {
    if (
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== pathToFileURL(page).href ||
      !isRequest(request)
    )
      throw new Error('INVALID_REQUEST')
    if (workers.size >= 5) throw new Error('BUSY')
    if (request.op === 'open') {
      const target = host.index.get(request.handle)
      if (!target) throw new Error('STALE_SESSION')
      host.active = request.handle
      host.touch(request.handle)
      const live = host.state.live[request.handle]
      if (live) return { leaf: live.leaf, tree: live.tree, lines: live.lines }
      const { trust, ...snapshot } = await run({
        v: 1,
        op: 'open',
        path: target.path,
        id: target.id,
        cwd: target.row.cwd,
      })
      if (snapshot.stamp && !host.owners.has(request.handle)) {
        host.observed.set(request.handle, snapshot.stamp)
        if (trust) host.trustedRoots.set(request.handle, target.row.cwd)
        else host.trustedRoots.delete(request.handle)
      }
      return snapshot
    }
    if (listing) throw Error('BUSY')
    listing = true
    try {
      let next = request.source === 'default' ? undefined : host.directory
      if (request.source === 'choose') {
        const result = await dialog.showOpenDialog(win, {
          title: '选择含 Pi 会话文件的目录',
          properties: ['openDirectory'],
        })
        if (result.canceled || !result.filePaths[0]) return null
        next = result.filePaths[0]
      }
      const items = await run({ v: 1, op: 'list', directory: next })
      return host.catalog(items, next)
    } finally {
      listing = false
    }
  })
  await win.loadFile(page)
}

app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => {
  for (const worker of workers) worker.kill()
})
if (app.requestSingleInstanceLock()) void app.whenReady().then(start)
else app.quit()
