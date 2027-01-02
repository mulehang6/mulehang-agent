import { app, dialog, utilityProcess, shell, type BrowserWindow } from 'electron'
import { Activations, canSuspend } from './lifecycle.ts'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, renameSync, realpathSync } from 'node:fs'
import { resolve, join } from 'node:path'
import {
  actions,
  events,
  type Action,
  type State,
  type Live,
  type Event,
  type Reply,
  type Prefs,
  type TerminalView,
} from '@mulehang/contracts'
import type { Candidate } from '@mulehang/pi-runtime'
import type { Boot } from '@mulehang/pi-runtime/live'
import { files, read, save, changes, local } from '@mulehang/workspace'

export function workerPath() {
  return join(
    app.isPackaged ? join(process.resourcesPath, 'runtime') : app.getAppPath(),
    'packages/pi-runtime/dist/worker.mjs',
  )
}
/** Resolve one request at a time by ID. Approvals and stop may run while the prompt streams. */
function launch(
  input: Boot,
  update: (live: Live, item: Candidate, stamp: string) => void,
  terminal: (term: TerminalView) => void,
  exit: () => void,
) {
  const proc = utilityProcess.fork(workerPath(), [], {
    cwd: input.cwd,
    stdio: 'ignore',
    serviceName: 'Pi · ' + input.cwd.split(/[\\/]/).at(-1),
  })
  const pending = new Map<string, (error?: string) => void>()
  let dead = false
  proc.on('message', (msg) => {
    if (msg.live) update(msg.live, msg.item, msg.stamp)
    else if (msg.term) terminal(msg.term)
    else pending.get(msg.rid)?.(msg.ok ? undefined : msg.error)
  })
  proc.once('exit', () => {
    dead = true
    for (const fn of pending.values()) fn('WORKER_EXITED')
    exit()
  })
  function request(op: string, payload: object = {}, timeout = 30000) {
    return new Promise<void>((ok, fail) => {
      if (dead) return fail(Error('WORKER_EXITED'))
      const rid = randomUUID()
      const timer = setTimeout(() => pending.get(rid)?.('操作超时，结果未知，请重新加载'), timeout)
      pending.set(rid, (error) => {
        clearTimeout(timer)
        pending.delete(rid)
        if (error) fail(Error(error))
        else ok()
      })
      proc.postMessage({ v: 1, op, rid, ...payload })
    })
  }
  return {
    verify: () => request('verify').catch(() => {}),
    boot: () => request('boot', { input }, 60000),
    act: (action: Action) => request('act', { action }),
    async close() {
      try {
        await request('dispose', {}, 5000)
      } catch {
      } finally {
        if (!dead) proc.kill()
      }
    },
  }
}
type Owner = ReturnType<typeof launch>
/** Single-window authority for session handles, drafts, presentation and trusted project roots. */
export class Host {
  win: BrowserWindow
  index = new Map<string, Candidate>()
  owners = new Map<string, Owner>()
  observed = new Map<string, string>()
  directory?: string
  opening = new Set<string>()
  private starts = new Activations<Reply>()
  private closing = new Map<string, Promise<void>>()
  private lastUsed = new Map<string, number>()
  private approved = new Set<string>()
  private quitting = false
  trustedRoots = new Map<string, string>()
  active = ''
  submissions = new Map<string, string>()
  prefPath = join(app.getPath('userData'), 'workbench-v1.json')
  state: State = {
    live: {},
    drafts: {},
    terms: {},
    prefs: { places: {}, light: false, group: false, compact: false, width: 350 },
  }
  constructor(win: BrowserWindow) {
    this.win = win
    if (existsSync(this.prefPath)) {
      try {
        const data = JSON.parse(readFileSync(this.prefPath, 'utf8')) as Prefs
        if (typeof data.places !== 'object' || !data.places || !Number.isInteger(data.width))
          throw Error()
        this.state.prefs = data
      } catch {
        renameSync(this.prefPath, this.prefPath + '.invalid-' + Date.now())
      }
    }
  }
  send(event: Event) {
    if (!this.win.isDestroyed()) this.win.webContents.send(events, event)
  }
  savePrefs() {
    const tmp = this.prefPath + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.state.prefs))
    renameSync(tmp, this.prefPath)
  }
  /** Keep activated sessions indexed even before their first Pi message creates a file. */
  catalog(items: Candidate[], directory?: string) {
    const next = new Map(items.map((it) => [it.row.handle, it]))
    for (const key of this.owners.keys()) {
      const it = this.index.get(key)
      if (it) next.set(key, it)
    }
    for (const handle of this.observed.keys()) {
      if (!next.has(handle)) {
        this.observed.delete(handle)
        this.trustedRoots.delete(handle)
        this.lastUsed.delete(handle)
      }
    }
    this.index = next
    this.directory = directory
    return {
      rows: [...next.values()].map((it) => it.row).sort((a, b) => b.updated - a.updated),
      custom: !!directory,
    }
  }
  touch(key: string) {
    this.lastUsed.set(key, Date.now())
  }
  suspendIdle() {
    for (const key of this.owners.keys()) {
      const live = this.state.live[key]
      if (
        !live ||
        key === this.active ||
        this.starts.has(key) ||
        this.opening.has(this.index.get(key)?.path ?? '') ||
        Date.now() - (this.lastUsed.get(key) ?? Date.now()) < 600000
      )
        continue
      if (!canSuspend(live, this.state.terms[key] ?? [], this.observed.get(key))) continue
      void this.detach(key)
      this.send({ type: 'sleep', handle: key })
    }
  }
  async detach(key: string) {
    if (this.closing.has(key)) return this.closing.get(key)
    this.lastUsed.delete(key)
    const owner = this.owners.get(key)
    this.owners.delete(key)
    delete this.state.live[key]
    delete this.state.terms[key]
    this.observed.delete(key)
    if (owner) {
      const closed = owner.close().finally(() => this.closing.delete(key))
      this.closing.set(key, closed)
      await closed
    }
  }
  /** A JSONL header alone never grants desktop access to its claimed cwd. */
  async connect(a: Extract<Action, { kind: 'create' | 'attach' }>): Promise<Reply> {
    const item = a.kind === 'attach' ? this.index.get(a.handle) : undefined
    const mode = a.kind === 'attach' ? a.mode : 'default'
    let cwd: string
    if (a.kind === 'create') {
      const result = await dialog.showOpenDialog(this.win, {
        title: '选择要交给 Pi 的工作目录',
        properties: ['openDirectory'],
      })
      if (!result.filePaths[0]) return {}
      cwd = realpathSync(result.filePaths[0])
      this.approved.add(cwd)
    } else {
      if (!item || !item.row.cwd) throw Error('STALE_SESSION')
      cwd = realpathSync(item.row.cwd)
      if (cwd !== resolve(item.row.cwd)) throw Error('不支持链接工作目录')
      if (this.state.live[a.handle]?.running) throw Error('BUSY')
    }
    const old = item?.row.handle
    let fresh = false
    const lock = item?.path ?? 'new'
    if (this.opening.has(lock)) throw Error('BUSY')
    this.opening.add(lock)
    let key = old ?? ''
    try {
      const warning =
        mode === 'full'
          ? '将以当前用户权限执行扩展、MCP 和命令，跳过常规审批。'
          : mode === 'auto'
            ? '符合条件的命令会交给当前模型单独审查，可能自动执行。'
            : 'Pi 将使用此目录和本机模型配置。'
      if (old) await this.closing.get(old)
      if (old && !this.observed.has(old)) throw Error('STALE_SESSION')
      const known = old && (this.trustedRoots.get(old) === cwd || this.approved.has(cwd))
      const terminals = old && this.state.terms[old]?.some((t) => !t.closed)
      const elevated = mode === 'auto' || mode === 'full'
      if (item && (!known || elevated || terminals)) {
        const result = await dialog.showMessageBox(this.win, {
          type: 'question',
          title: elevated ? '确认权限' : '确认工作目录',
          message: cwd,
          detail:
            warning +
            (terminals ? ' 切换权限将关闭此会话的终端。' : '') +
            ' 请勿与 CLI 同时写入同一会话。',
          buttons: ['取消', elevated ? '确认切换' : '允许访问'],
          defaultId: 0,
          cancelId: 0,
        })
        if (result.response !== 1) return {}
        this.approved.add(cwd)
      }
      if (this.quitting) throw Error('WORKER_EXITED')
      if (old && this.index.get(old)?.row.cwd !== item?.row.cwd) throw Error('STALE_SESSION')
      if (old && this.owners.has(old)) {
        if (this.state.live[old]?.running) throw Error('BUSY')
        await this.owners.get(old)!.act(a)
        const observed = this.observed.get(old)
        await this.detach(old)
        fresh = observed === 'new'
        if (!fresh && observed) this.observed.set(old, observed)
      }
      if (old && !fresh && !this.observed.has(old)) throw Error('STALE_SESSION')
      const input: Boot = {
        cwd,
        mode,
        item: fresh ? undefined : item,
        directory: this.directory,
        expected: old ? this.observed.get(old) : undefined,
      }
      const owner = launch(
        input,
        (live, current, stamp) => {
          const next = current.row.handle
          if (key && this.owners.get(key) !== owner) return
          if (next !== key && this.owners.has(next)) return
          if (next !== key && key) {
            if (fresh) {
              this.state.drafts[next] = this.state.drafts[key] ?? ''
              this.index.delete(key)
            }
            this.owners.delete(key)
            delete this.state.live[key]
            this.state.terms[next] = this.state.terms[key] ?? []
            delete this.state.terms[key]
          }
          key = next
          this.touch(key)
          this.observed.set(key, stamp)
          this.owners.set(key, owner)
          this.index.set(key, current)
          const prev = this.state.live[key]
          if (prev?.epoch === live.epoch && prev.seq >= live.seq) return
          if (live.accepted) {
            const submitted = this.submissions.get(live.accepted)
            if (submitted !== undefined && submitted === this.state.drafts[key]) live.draft = ''
            this.submissions.delete(live.accepted)
          }
          this.state.live[key] = live
          if (live.draft !== undefined) this.state.drafts[key] = live.draft
          this.send({ type: 'live', handle: key, live })
        },
        (term) => {
          if (this.owners.get(key) !== owner) return
          const row = this.state.terms[key]?.find((t) => t.tab === term.tab)
          if (!row) return
          row.text = (row.text + term.text).slice(-150000)
          row.closed = term.closed
          this.send({ type: 'terminal', handle: key, term })
        },
        () => {
          if (this.owners.get(key) !== owner) return
          this.owners.delete(key)
          this.lastUsed.delete(key)
          delete this.state.live[key]
          delete this.state.terms[key]
          this.observed.delete(key)
          this.send({
            type: 'alert',
            handle: key,
            error: 'Pi 进程退出，结果未知。请核对文件并重新载入会话。',
          })
        },
      )
      if (old) this.owners.set(old, owner)
      try {
        await owner.boot()
      } catch (e) {
        this.owners.delete(key)
        delete this.state.live[key]
        await owner.close()
        throw e
      }
      return { handle: key }
    } finally {
      this.opening.delete(lock)
    }
  }
  /** A cold conversation starts only when the user requests an operation. */
  prepare(handle: string): Promise<Reply> {
    if (this.state.live[handle] && !this.starts.has(handle)) return Promise.resolve({ handle })
    return this.starts.run(handle, () => this.connect({ kind: 'attach', mode: 'default', handle }))
  }
  async act(value: unknown): Promise<Reply> {
    const a = actions.parse(value)
    const prefs = this.state.prefs
    if (a.kind === 'prefs') {
      this.state.prefs = {
        group: a.group,
        light: a.light,
        compact: a.compact,
        width: a.width,
        places: prefs.places,
      }
      this.savePrefs()
      return {}
    }
    if (a.kind === 'place') {
      for (const key of a.handles) if (this.index.has(key)) prefs.places[key] = a.shelf
      this.savePrefs()
      return {}
    }
    if (a.kind === 'create' || a.kind === 'attach') return this.connect(a)
    const key = a.handle,
      item = this.index.get(key)
    if (!item) throw Error('STALE_SESSION')
    if (a.kind === 'draft') {
      this.state.drafts[key] = a.text
      return {}
    }
    this.touch(key)
    if (a.kind === 'prepare') return this.prepare(key)
    if (a.kind === 'release') {
      if (this.starts.has(key) || this.opening.has(item.path) || this.state.live[key]?.running)
        throw Error('BUSY')
      if (this.observed.get(key) === 'new') throw Error('此会话尚未保存，请先发送消息。')
      if (this.state.terms[key]?.some((t) => !t.closed)) throw Error('请先关闭此会话的终端。')
      await this.detach(key)
      return {}
    }
    if (a.kind === 'submit' || a.kind === 'tree' || a.kind === 'model') {
      if (!(await this.prepare(key)).handle) return {}
    }
    const owner = this.owners.get(key)
    if (!owner) throw Error('STALE_SESSION')
    const cwd = item.row.cwd
    switch (a.kind) {
      case 'files':
        return { entries: files(cwd, a.path) }
      case 'read':
        return { file: read(cwd, a.path) }
      case 'save':
        return { file: save(cwd, a.path, a.version, a.text) }
      case 'changes':
        return { changes: await changes(cwd) }
      case 'projectEditor':
      case 'external': {
        const path = a.kind === 'projectEditor' ? cwd : local(cwd, a.path).file
        if (
          a.kind === 'external' &&
          !/\.(ts|tsx|js|jsx|json|md|py|kt|java|css|html|txt|rs|go|c|cpp|yaml|yml)$/i.test(path)
        )
          throw Error('仅允许在编辑器中打开源文件')
        const result = await dialog.showMessageBox(this.win, {
          message: a.kind === 'projectEditor' ? '使用 VS Code 打开项目？' : '使用 VS Code 打开文件？',
          detail: path,
          buttons: ['取消', '打开'],
          cancelId: 0,
        })
        if (result.response === 1)
          await shell.openExternal(
            'vscode://file/' + path.replaceAll('\\', '/').split('/').map(encodeURIComponent).join('/'),
          )
        return {}
      }
      case 'terminal': {
        const terms = (this.state.terms[key] ??= [])
        if (a.action === 'open' && terms.some((t) => t.tab === a.tab)) throw Error('BUSY')
        if (a.action === 'open') terms.push({ tab: a.tab, text: '', closed: false })
        if (a.action === 'close') this.state.terms[key] = terms.filter((t) => t.tab !== a.tab)
        break
      }
    }
    if (a.kind === 'submit') {
      this.submissions.set(a.requestId, a.text)
      if (this.submissions.size > 128) this.submissions.delete(this.submissions.keys().next().value!)
    }
    try {
      await owner.act(a)
    } catch (e) {
      if (a.kind === 'submit') this.submissions.delete(a.requestId)
      if (a.kind === 'terminal' && a.action === 'open')
        this.state.terms[key] = this.state.terms[key]?.filter((t) => t.tab !== a.tab) ?? []
      throw e
    }
    if (a.kind === 'submit' && prefs.places[key] === 'settled') {
      prefs.places[key] = 'working'
      this.savePrefs()
    }
    return { handle: [...this.owners].find(([, o]) => o === owner)?.[0] }
  }
  verify() {
    for (const owner of this.owners.values()) void owner.verify()
  }
  async close() {
    this.quitting = true
    await Promise.all([
      ...this.closing.values(),
      ...[...this.owners.keys()].map((key) => this.detach(key)),
    ])
  }
}
