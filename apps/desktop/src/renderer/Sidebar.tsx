import { SessionMenu, type Target } from './SessionMenu.tsx'
import { useState, useRef, useEffect } from 'react'
import {
  FolderPlus,
  PanelLeftClose,
  FolderGit2,
  Monitor,
  GitFork,
  ChartNoAxesColumn,
  ListFilter,
  Check,
  CircleCheck,
  ShieldQuestion,
  X,
  Search,
  SquarePen,
  Settings,
  Pin,
  CheckCheck,
  ChevronRight,
  Undo2,
} from 'lucide-react'
import { project, type Desk } from './session.ts'
import type { SessionRow } from '@mulehang/contracts'
import { ProjectBadge } from './ProjectBadge.tsx'

function relativeTime(stamp: number, now: number) {
  const seconds = Math.floor((now - stamp) / 1000)
  if (seconds < 60) return '刚刚'
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm'
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h'
  return Math.floor(seconds / 86400) + 'd'
}
const time = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
/** Placement lives independently of Pi's activity status. */
export function Sidebar({
  d,
  settings,
  collapse,
  tree,
  usage,
}: {
  d: Desk
  settings: () => void
  collapse: () => void
  tree: () => void
  usage: () => void
}) {
  const [now, tick] = useState(Date.now)
  const [status, filterBy] = useState('全部')
  const filters = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000)
    return () => clearInterval(timer)
  }, [])
  const [filter, search] = useState(''),
    [expanded, toggle] = useState(false),
    [batch, select] = useState<string[]>([])
  const [undo, setUndo] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!Object.keys(undo).length) return
    const timeout = setTimeout(() => setUndo({}), 6000)
    return () => clearTimeout(timeout)
  }, [undo])
  const [target, menu] = useState<Target>()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const searchShortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', searchShortcut)
    return () => window.removeEventListener('keydown', searchShortcut)
  }, [])
  const { prefs, live } = d.state
  const query = filter.trim().toLowerCase()
  const place = (h: string) => prefs.places[h] ?? 'working'
  const rows = d.catalog.rows.filter((r) => {
    const session = live[r.handle]
    if (status === '进行中' && !session?.running) return false
    if (status === '待处理' && !session?.pending.length) return false
    if (status === '已置顶' && place(r.handle) !== 'pinned') return false
    return (r.cwd + ' ' + (session?.title || r.title)).toLowerCase().includes(query)
  })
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
        onContextMenu={(e) => {
          e.preventDefault()
          if (!d.busy) menu({ row: r, x: e.clientX, y: e.clientY })
        }}
        onDragStart={(e) => e.dataTransfer.setData('text/plain', h)}
      >
        <button
          disabled={d.busy}
          className="row"
          aria-haspopup="menu"
          onKeyDown={(e) => {
            if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
              e.preventDefault()
              const b = e.currentTarget.getBoundingClientRect()
              menu({ row: r, x: b.x + 24, y: b.top + 28 })
            }
          }}
          aria-current={h === d.key}
          title={r.cwd + '\n' + (l?.title || r.title)}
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
            <ProjectBadge cwd={r.cwd} />
            <span title={r.cwd}>{directory}</span>
            {pin && <Pin />}
            <time
              title={time.format(r.updated)}
              className={
                l?.pending.length
                  ? 'warn'
                  : l?.error
                    ? 'failed'
                    : l?.running
                      ? 'accent'
                      : l?.stage === '已完成'
                        ? 'green'
                        : ''
              }
            >
              {l?.pending.length ? (
                <>
                  <ShieldQuestion />
                  待处理
                </>
              ) : l?.error ? (
                '异常'
              ) : l?.running ? (
                l.stage
              ) : l?.stage === '已完成' ? (
                <>
                  <CircleCheck />
                  完成
                </>
              ) : (
                relativeTime(r.updated, now)
              )}
            </time>
          </small>
          <b>{l?.title || r.title}</b>
          <small>
            {l?.branch ? <FolderGit2 /> : <Monitor />}
            <span title={r.cwd}>{l?.branch || '本机'}</span>
            <i className="pi-mark" title={l?.model || 'Pi'}>
              π
            </i>
          </small>
        </button>
        <div className="rowtools">
          <button
            tabIndex={-1}
            title={pin ? '取消置顶' : '置顶'}
            onClick={() => move([h], pin ? 'working' : 'pinned')}
          >
            <Pin />
          </button>
          <button
            tabIndex={-1}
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
        <button title="收起侧栏" aria-label="收起侧栏" onClick={collapse}>
          <PanelLeftClose />
        </button>
        <b>
          Mulehang <span>Pi</span>
        </b>
      </header>
      <div className="sidebar-actions">
        <div className="search">
          <Search />
          <input
            ref={input}
            value={filter}
            type="text"
            aria-label="搜索会话或项目"
            title="搜索会话或项目 (Ctrl+K)"
            placeholder="搜索"
            onKeyDown={(e) => {
              if (e.key === 'Escape') search('')
            }}
            onChange={(e) => search(e.target.value)}
          />
          {filter && (
            <button
              title="清空搜索"
              onClick={() => {
                search('')
                input.current?.focus()
              }}
            >
              <X />
            </button>
          )}
        </div>
        <button title="筛选会话" popoverTarget="row-filters" aria-pressed={status !== '全部'}>
          <ListFilter />
        </button>
        <div ref={filters} className="filters" popover="auto" id="row-filters">
          {['全部', '进行中', '待处理', '已置顶'].map((option) => (
            <button
              key={option}
              onClick={() => {
                filterBy(option)
                filters.current?.hidePopover()
              }}
            >
              {option}
              {option === status && <Check />}
            </button>
          ))}
        </div>
        <button title="选择会话目录" disabled={d.busy} onClick={() => d.reload('choose')}>
          <FolderPlus />
        </button>
        <button title="新建会话" disabled={d.busy} onClick={() => d.connect()}>
          <SquarePen />
        </button>
      </div>
      {d.catalog.custom && <button onClick={() => d.reload('default')}>返回 Pi 默认来源</button>}
      <nav>
        {groups.map(([cwd, items]) => (
          <section key={cwd}>
            {prefs.group && (
              <h3 title={cwd}>
                {labels.get(project(cwd))?.size === 1 ? project(cwd) : cwd || '未知目录'}
              </h3>
            )}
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
        className="spread shelf"
        aria-expanded={expanded}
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
        <button title="设置" onClick={settings}>
          <Settings />
        </button>
        <button title="会话树" disabled={!d.view} onClick={tree}>
          <GitFork />
        </button>
        <button title="模型与资源" onClick={usage}>
          <ChartNoAxesColumn />
        </button>
      </footer>
      {target && <SessionMenu target={target} d={d} close={() => menu(undefined)} move={move} />}
    </aside>
  )
}
