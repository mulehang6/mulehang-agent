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
  EXTERNAL_CHANGE: '会话已在其他位置更改，请重新载入。草稿已保留。',
  BUSY: '会话正在运行，请先停止。',
  STALE_APPROVAL: '此请求已经失效',
  STALE_SESSION: '会话已变化，请重新载入。',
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
  if (event.type === 'preferences') return { ...state, prefs: event.prefs }
  const key = event.handle
  if (event.type === 'alert' || event.type === 'sleep') {
    const live = { ...state.live }
    delete live[key]
    const terms = { ...state.terms }
    delete terms[key]
    return { ...state, live, terms }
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
  const reading = useRef<Promise<Snapshot> | undefined>(undefined)
  const current = useRef('')
  const busyRef = useRef(false)
  const background = useRef<Promise<Catalog | null> | undefined>(undefined)
  const key = selected?.handle ?? ''
  const live = state.live[key]
  const draft = state.drafts[key] ?? ''
  const draftEdits = useRef(new Map<string, number>())
  async function restore() {
    const before = new Map(draftEdits.current)
    const snapshot = await api.restore()
    setState((prev) => {
      const drafts = { ...snapshot.drafts }
      for (const [id, version] of draftEdits.current) {
        if (version !== before.get(id)) drafts[id] = prev.drafts[id] ?? ''
      }
      return { ...snapshot, drafts }
    })
  }
  async function act(a: Action): Promise<Reply> {
    if ('handle' in a && ['prepare', 'submit', 'attach', 'tree', 'model'].includes(a.kind)) {
      if (current.current !== a.handle) return {}
      const serial = ticket.current
      try {
        await reading.current
      } catch {
        if (serial === ticket.current) setError(errors.STALE_SESSION!)
        return { error: 'STALE_SESSION' }
      }
      if (serial !== ticket.current) return {}
    }
    const r = await api.act(a).catch(() => ({ error: '桌面连接已断开' }))
    if (r.error) setError(errors[r.error] ?? r.error)
    return r
  }
  function edit(text: string, id = key) {
    draftEdits.current.set(id, (draftEdits.current.get(id) ?? 0) + 1)
    setState((s) => ({ ...s, drafts: { ...s.drafts, [id]: text } }))
    void act({ kind: 'draft', handle: id, text })
  }
  async function open(row?: SessionRow) {
    const n = ++ticket.current
    current.current = row?.handle ?? ''
    reading.current = undefined
    setSelected(row)
    setError('')
    setSnapshot(undefined)
    if (!row) return
    try {
      reading.current = api.open(row.handle)
      const view = await reading.current
      if (n === ticket.current) setSnapshot(view)
    } catch {
      if (n === ticket.current) setError('无法读取会话，请重新载入。')
    }
  }
  async function reload(source: Source = 'current', prefer = key) {
    busyRef.current = true
    setBusy(true)
    try {
      await background.current
      const next = await api.list(source)
      if (!next) return
      setCatalog(next)
      await restore()
      void open(next.rows.find((r) => r.handle === prefer) ?? next.rows[0])
    } catch {
      setError('无法读取 Pi 目录，请检查配置。')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  async function recover(id = key) {
    if (!id || state.live[id]?.running) return
    const result = await act({ kind: 'release', handle: id })
    if (result.error) return
    setState((prev) => merge(prev, { type: 'sleep', handle: id }))
    if (current.current === id) {
      const row = catalog.rows.find((r) => r.handle === id)
      if (row) await open(row)
      else await reload('current', id)
    }
  }
  async function prepare() {
    if (!key) return false
    if (live) return true
    const serial = ticket.current
    const result = await act({ kind: 'prepare', handle: key })
    return !!result.handle && serial === ticket.current
  }
  async function connect(mode?: Mode) {
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const r = await act(mode ? { kind: 'attach', mode, handle: key } : { kind: 'create' })
      // Switching permissions on a persisted session keeps its handle. Its live events already
      // update the controls, and a late catalog restore could otherwise overwrite edits in flight.
      if (r.handle && (!mode || r.handle !== key)) await reload('current', r.handle)
      else if (r.error && mode) await restore()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  async function tree(method: 'rename' | 'navigate' | 'fork' | 'clone', value: string, id = key) {
    if (!value) return
    const r = await act({ kind: 'tree', handle: id, method, value })
    if (r.handle) await reload('current', r.handle)
  }
  useEffect(() => {
    const off = api.watch((event) => {
      if (event.type === 'alert') setError(event.error)
      setState((prev) => merge(prev, event))
    })
    void reload()
    let timeout: ReturnType<typeof setTimeout>
    const sync = () => {
      clearTimeout(timeout)
      timeout = setTimeout(async () => {
        if (busyRef.current || background.current) return
        const serial = ticket.current
        const list = api.list('current').catch(() => null)
        background.current = list
        const next = await list
        background.current = undefined
        if (!next || busyRef.current || serial !== ticket.current) return
        setCatalog(next)
        if (!current.current && next.rows[0]) void open(next.rows[0])
      }, 350)
    }
    window.addEventListener('focus', sync)
    return () => {
      off()
      clearTimeout(timeout)
      window.removeEventListener('focus', sync)
    }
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
    prepare,
    recover,
    connect,
    reload,
    open,
    tree,
  }
}
export type Desk = ReturnType<typeof useSession>
