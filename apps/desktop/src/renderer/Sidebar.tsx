import { useState } from 'react'
import {
  FolderOpen,
  Folder,
  RefreshCw,
  Search,
  FolderTree,
  SquarePen,
  Settings2,
  Pin,
  CheckCheck,
  ChevronRight,
  Undo2,
  GitBranch,
} from 'lucide-react'
import { project, type Desk } from './session.ts'
import type { SessionRow } from '@mulehang/contracts'

const time = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
/** Placement lives independently of Pi's activity status. */
export function Sidebar({ d, settings }: { d: Desk; settings: () => void }) {
  const [filter, search] = useState(''),
    [expanded, toggle] = useState(false),
    [batch, select] = useState<string[]>([])
  const [undo, setUndo] = useState<Record<string, string>>({})
  const { prefs, live } = d.state
  const query = filter.trim().toLowerCase()
  const place = (h: string) => prefs.places[h] ?? 'working'
  const rows = d.catalog.rows.filter((r) =>
    (r.cwd + ' ' + (live[r.handle]?.title || r.title)).toLowerCase().includes(query),
  )
  const labels = new Map<string, Set<string>>()
  for (const row of d.catalog.rows) {
    const name = project(row.cwd)
    const projectDirs = labels.get(name) ?? new Set()
    projectDirs.add(row.cwd)
    labels.set(name, projectDirs)
  }
  const settled = rows.filter((r) => place(r.handle) === 'settled')
  const active = rows
    .filter((r) => place(r.handle) !== 'settled')
    .sort((a, b) => Number(place(b.handle) === 'pinned') - Number(place(a.handle) === 'pinned'))
  const groups = prefs.group
    ? Object.entries(Object.groupBy(active, (r) => r.cwd)).sort(([a], [b]) => a.localeCompare(b))
    : [['', active] as const]
  async function move(handles: string[], shelf: 'working' | 'settled' | 'pinned') {
    if (!handles.length) return
    setUndo(Object.fromEntries(handles.map((h) => [h, place(h)])))
    await d.act({ kind: 'place', handles, shelf })
    select([])
    await d.restore()
  }
  async function revert() {
    for (const shelf of ['working', 'settled', 'pinned'] as const)
      await d.act({ kind: 'place', handles: Object.keys(undo).filter((h) => undo[h] === shelf), shelf })
    await d.restore()
    setUndo({})
  }
  function row(r: SessionRow) {
    const h = r.handle,
      l = live[h],
      done = place(h) === 'settled',
      pin = place(h) === 'pinned'
    const label = project(r.cwd)
    const directory = labels.get(label)!.size > 1 ? r.cwd : label
    return (
      <div
        key={h}
        className={'wrap ' + (batch.includes(h) ? 'picked' : '')}
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/plain', h)}
      >
        <button
          disabled={d.busy}
          className="row"
          aria-current={h === d.key}
          title={r.cwd + '\n' + r.title}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey)
              select(batch.includes(h) ? batch.filter((x) => x !== h) : [...batch, h])
            else {
              select([])
              void d.open(r)
            }
          }}
        >
          <small>
            <Folder />
            <span title={r.cwd}>{directory}</span>
            {pin && <Pin />}
            <time className={l?.pending.length ? 'warn' : l?.running ? 'accent' : ''}>
              {l?.pending.length
                ? '待处理'
                : l?.running
                  ? l.stage
                  : l?.error
                    ? '异常'
                    : time.format(r.updated)}
            </time>
          </small>
          <b>{l?.title || r.title}</b>
          <small>
            <GitBranch />
            <span>{l?.branch || r.cwd || '未记录目录'}</span>
            <strong>π</strong>
          </small>
        </button>
        <div className="rowtools">
          <button
            title={pin ? '取消置顶' : '置顶'}
            onClick={() => move([h], pin ? 'working' : 'pinned')}
          >
            <Pin />
          </button>
          <button
            title={done ? 'Un-settle' : 'Settle'}
            onClick={() => move(batch.includes(h) ? batch : [h], done ? 'working' : 'settled')}
          >
            {done ? <Undo2 /> : <CheckCheck />}
          </button>
        </div>
      </div>
    )
  }
  return (
    <aside>
      <header>
        <svg width="21" height="20" viewBox="0 0 24 20">
          <path fill="#b5a3ff" d="M1 19V3L5 1L12 8L19 1L23 3V19L18 16V9L12 15L6 9V16Z" />
          <path fill="#7861e8" d="M5 1L15 12L12 15L1 4V3Z" />
        </svg>
        Mulehang
        <button title="选择会话目录" disabled={d.busy} onClick={() => d.reload('choose')}>
          <FolderOpen />
        </button>
        <button title="新建会话" disabled={d.busy} onClick={() => d.connect()}>
          <SquarePen />
        </button>
      </header>
      <div className="search">
        <Search />
        <input
          value={filter}
          type="search"
          placeholder="搜索会话或项目"
          onChange={(e) => search(e.target.value)}
        />
        <button
          title="按项目排序"
          aria-pressed={prefs.group}
          onClick={async () => {
            const { places, ...options } = prefs
            await d.act({ kind: 'prefs', ...options, group: !prefs.group })
            await d.restore()
          }}
        >
          <FolderTree />
        </button>
        <button title="刷新会话" disabled={d.busy} onClick={() => d.reload()}>
          <RefreshCw />
        </button>
      </div>
      {d.catalog.custom && <button onClick={() => d.reload('default')}>返回 Pi 默认来源</button>}
      <nav>
        {groups.map(([cwd, items]) => (
          <section key={cwd}>
            {prefs.group && <h3 title={cwd}>{cwd || '未知目录'}</h3>}
            {items?.map(row)}
          </section>
        ))}
        {!rows.length && <p>{d.busy ? '正在读取…' : filter ? '没有匹配的会话' : '暂无会话'}</p>}
      </nav>
      {!!batch.length && (
        <button onClick={() => move(batch, 'settled')}>整理选中的 {batch.length} 条会话</button>
      )}
      {!!Object.keys(undo).length && (
        <button onClick={revert}>
          <Undo2 />
          撤销整理
        </button>
      )}
      <button
        className="spread"
        onClick={() => toggle(!expanded)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const h = e.dataTransfer.getData('text/plain')
          if (rows.some((r) => r.handle === h)) void move(batch.includes(h) ? batch : [h], 'settled')
        }}
      >
        Settled <span>{settled.length}</span>
        <ChevronRight />
      </button>
      {(expanded || query) && !!settled.length && <div className="settled">{settled.map(row)}</div>}
      <footer>
        <button onClick={settings}>
          <Settings2 />
          设置
        </button>
        <span>Pi · {d.catalog.rows.length}</span>
      </footer>
    </aside>
  )
}
