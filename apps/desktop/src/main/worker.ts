import { projectTrust, listSessions, readSession, stamp } from '@mulehang/pi-runtime'
import { start } from '@mulehang/pi-runtime/live'
import { actions, type Action } from '@mulehang/contracts'
import type { IPty } from '@lydell/node-pty'

export type Query =
  | { v: 1; op: 'list'; directory?: string }
  | { v: 1; op: 'open'; path: string; id: string; cwd?: string }
/** Discovery never activates a provider or any user extensions. */
async function query(input: Query) {
  if (input.op === 'list' && (input.directory === undefined || typeof input.directory === 'string'))
    return listSessions(input.directory)
  if (input.op === 'open' && typeof input.path === 'string' && typeof input.id === 'string') {
    const before = stamp(input.path)
    const view = await readSession(input.path, input.id, true)
    if (stamp(input.path) !== before) throw Error('EXTERNAL_CHANGE')
    return { ...view, stamp: before, trust: input.cwd ? projectTrust(input.cwd) : null }
  }
  throw Error('INVALID_REQUEST')
}
const port = process.parentPort
const send = (message: unknown) => port.postMessage(message)
let runtime: Awaited<ReturnType<typeof start>> | undefined
const tabs = new Map<string, IPty>()
/** PTYs are opened by desktop gestures only. They are never registered as agent tools. */
async function terminal(a: Extract<Action, { kind: 'terminal' }>) {
  const tab = a.tab,
    term = tabs.get(tab)
  if (a.action === 'open' && !term) {
    if (tabs.size >= 8) throw Error('终端数已达上限')
    const { default: pty } = await import('@lydell/node-pty')
    const shell = process.platform === 'win32' ? 'powershell.exe' : '/bin/bash'
    const proc = pty.spawn(shell, [], {
      cwd: process.cwd(),
      name: 'xterm-256color',
      cols: a.cols ?? 90,
      rows: a.rows ?? 14,
    })
    tabs.set(tab, proc)
    proc.onData((text) => send({ term: { tab, text, closed: false } }))
    proc.onExit(({ exitCode }) => {
      tabs.delete(tab)
      send({ term: { tab, text: '\r\n[退出 ' + exitCode + ']', closed: true } })
    })
  } else if (a.action === 'write') term?.write(a.text ?? '')
  else if (a.action === 'resize' && a.cols && a.rows) term?.resize(a.cols, a.rows)
  else if (a.action === 'close') {
    term?.kill()
    tabs.delete(tab)
  }
}
port.on('message', async ({ data }) => {
  const rid = data?.rid
  try {
    if (data?.v !== 1) throw Error('INVALID_REQUEST')
    if (data.op === 'boot' && !runtime) {
      runtime = await start(data.input, (live, item, stamp) => send({ live, item, stamp }))
    } else if (data.op === 'verify') {
      runtime?.verify()
    } else if (data.op === 'dispose') {
      for (const term of tabs.values()) term.kill()
      await runtime?.close()
    } else if (data.op === 'act' && runtime) {
      const action = actions.parse(data.action)
      if (action.kind === 'terminal') await terminal(action)
      else await runtime.act(action)
    } else if (!runtime && !rid) {
      send({ ok: true, value: await query(data) })
      return
    } else throw Error('INVALID_REQUEST')
    send({ rid, ok: true })
  } catch (e) {
    const error = e instanceof Error ? e.message : 'WORKER_EXITED'
    send({
      rid,
      ok: false,
      error: /^(?:EXTERNAL_CHANGE|BUSY|STALE_APPROVAL|[\u4e00-\u9fa5])/.test(error)
        ? error.slice(0, 120)
        : 'Pi 操作失败，请核对配置和工作目录',
    })
  }
})
