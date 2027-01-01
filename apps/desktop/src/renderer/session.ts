import { useEffect, useState, useRef } from 'react'
import type {
  Catalog,
  SessionRow,
  Snapshot,
  Source,
  State,
  Action,
  Mode,
  Reply,
  Event,
  Desktop,
} from '@mulehang/contracts'
declare global {
  interface Window {
    mulehang: Desktop
  }
}
export const api = window.mulehang
export const modes: Record<Mode, string> = {
  readonly: '只读',
  default: '默认',
  auto: 'Auto',
  full: '完全访问',
}
export function project(path: string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? '未知目录'
}
const errors: Record<string, string> = {
  EXTERNAL_CHANGE: 'Pi CLI 已更改会话，请断开并刷新后再继续。草稿已保留。',
  BUSY: '会话正在运行，请先停止。',
  STALE_APPROVAL: '此请求已经失效',
  STALE_SESSION: '会话已变化，请刷新。',
  CONFLICT: '磁盘文件已变更，草稿已保留。',
  OUTSIDE: '路径越界或包含链接',
  UNSUPPORTED: '文件过大或不是 UTF-8 文本',
  TOO_MANY: '工作区超过 200 个变更，无法完整展示。',
}
const initial: State = {
  live: {},
  terms: {},
  drafts: {},
  prefs: { group: false, light: false, compact: false, width: 350, places: {} },
}
/** Replace only the addressed snapshot. Renderer reloads never resubmit drafts. */
export function merge(state: State, event: Event): State {
  const key = event.handle
  if (event.type === 'alert') {
    const live = { ...state.live }
    delete live[key]
    return { ...state, live }
  }
  if (event.type === 'terminal') {
    const term = event.term
    const terms = state.terms[key] ?? []
    const rows = terms.some((t) => t.tab === term.tab)
      ? terms.map((t) =>
          t.tab === term.tab ? { ...term, text: (t.text + term.text).slice(-150000) } : t,
        )
      : [...terms, term]
    return { ...state, terms: { ...state.terms, [key]: rows } }
  }
  const prev = state.live[key],
    live = event.live
  if (prev?.epoch === live.epoch && prev.seq >= live.seq) return state
  return {
    ...state,
    live: { ...state.live, [key]: live },
    drafts: live.draft === undefined ? state.drafts : { ...state.drafts, [key]: live.draft },
  }
}
export function useSession() {
  const [catalog, setCatalog] = useState<Catalog>({ rows: [], custom: false })
  const [selected, setSelected] = useState<SessionRow>()
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [state, setState] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ticket = useRef(0)
  const key = selected?.handle ?? ''
  const live = state.live[key]
  const draft = state.drafts[key] ?? ''
  async function restore() {
    setState(await api.restore())
  }
  async function act(a: Action): Promise<Reply> {
    const r = await api.act(a).catch(() => ({ error: '桌面连接已断开' }))
    if (r.error) setError(errors[r.error] ?? r.error)
    return r
  }
  function edit(text: string, id = key) {
    setState((s) => ({ ...s, drafts: { ...s.drafts, [id]: text } }))
    void act({ kind: 'draft', handle: id, text })
  }
  async function open(row?: SessionRow) {
    const n = ++ticket.current
    setSelected(row)
    setError('')
    setSnapshot(undefined)
    if (!row) return
    try {
      const view = await api.open(row.handle)
      if (n === ticket.current) setSnapshot(view)
    } catch {
      if (n === ticket.current) setError('无法读取会话，请刷新目录后重试。')
    }
  }
  async function reload(source: Source = 'current', prefer = key) {
    setBusy(true)
    try {
      const next = await api.list(source)
      if (!next) return
      setCatalog(next)
      await restore()
      await open(next.rows.find((r) => r.handle === prefer) ?? next.rows[0])
    } catch {
      setError('无法读取 Pi 目录，请检查配置。')
    } finally {
      setBusy(false)
    }
  }
  async function connect(mode?: Mode) {
    setBusy(true)
    setError('')
    try {
      const r = await act(mode ? { kind: 'attach', mode, handle: key } : { kind: 'create' })
      if (r.handle) await reload('current', r.handle)
    } finally {
      setBusy(false)
    }
  }
  async function tree(method: 'rename' | 'navigate' | 'fork' | 'clone', value: string) {
    if (!value) return
    const r = await act({ kind: 'tree', handle: key, method, value })
    if (!r.error) await reload('current', r.handle ?? key)
  }
  useEffect(() => {
    const off = api.watch((event) => {
      if (event.type === 'alert') setError(event.error)
      setState((prev) => merge(prev, event))
    })
    void reload()
    return off
  }, [])
  return {
    catalog,
    state,
    key,
    live,
    draft,
    busy,
    error,
    selected,
    view: live ?? snapshot,
    edit,
    setError,
    act,
    restore,
    connect,
    reload,
    open,
    tree,
  }
}
export type Desk = ReturnType<typeof useSession>
