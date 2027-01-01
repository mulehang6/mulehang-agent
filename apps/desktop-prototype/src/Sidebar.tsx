import { useEffect, useRef, useState } from 'react'
import { ContextMenu } from '@base-ui/react/context-menu'
import {
  AlarmClock,
  AlarmClockOff,
  Check,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Folder,
  FolderGit2,
  FolderPlus,
  Layers,
  ListFilter,
  LoaderCircle,
  MessageCircleQuestion,
  PanelLeft,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings2,
  ShieldQuestion,
  SquarePen,
  SquareTerminal,
  Undo2,
} from 'lucide-react'
import { projects } from './data.ts'
import { current, type Session } from './session.ts'
import { Brand, Icon, Pick, type Overlay } from './ui'
import { range, shelf, type Shelf } from './threads.ts'
import type { useThreads } from './useThreads'

type Props = {
  s: Session
  all: Session[]
  threads: ReturnType<typeof useThreads>
  terminal: boolean
  show: (o: Overlay) => void
  close: () => void
  select: (s: Session) => void
  newSession: (i: number) => void
  rename: (id: string, title: string) => void
  reorder: (from: string, to: string, after: boolean) => void
}
type Sweep = { group: Shelf; ids: string[] }
const badges = ['AT', 'ST', 'DS']
const actions = {
  working: { label: 'Settle', icon: Check, target: 'settled' },
  settled: { label: 'Un-settle', icon: Undo2, target: 'working' },
  snoozed: { label: 'Wake', icon: AlarmClockOff, target: 'working' },
} as const

/** The trailing slot swaps status for controls on hover or keyboard focus. */
function ThreadStatus({ item, until }: { item: Session; until?: number }) {
  const n = current(item)
  if (until)
    return (
      <span>
        <AlarmClock size={13} />
        {new Date(until).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
      </span>
    )
  if (n?.approval === 'pending')
    return (
      <span className="gold">
        <ShieldQuestion size={14} />
        待审批
      </span>
    )
  if (n?.question)
    return (
      <span className="gold">
        <MessageCircleQuestion size={14} />
        待回答
      </span>
    )
  if (item.running)
    return (
      <span>
        <LoaderCircle className="spin" size={13} />
        运行中
      </span>
    )
  if (n?.stop) return <span>已停止</span>
  if (n && item.when === '现在')
    return (
      <span className="done">
        <CircleCheck size={14} />
        Done
      </span>
    )
  return <span>{item.when}</span>
}

/** Keep the agent identifier compact and expose the selected model on hover. */
function AgentMark({ model }: { model: string }) {
  return (
    <span className="agentMark" title={'Pi · ' + model}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-label="Pi">
        <path fillRule="evenodd" d="M1 1h14v14H1zm3 3v8h2V6h4v6h2V4z" />
      </svg>
    </span>
  )
}

/** Keep the native drag gesture on the card separate from action-button sweeps. */
export function Sidebar({
  all,
  s,
  threads: t,
  select,
  close,
  show,
  newSession,
  rename,
  reorder,
  terminal,
}: Props) {
  const [editing, edit] = useState('')
  const [sweep, setSweep] = useState<Sweep>()
  const [drag, dragging] = useState<{ from: string; to?: string; after?: boolean }>()
  const list = useRef<HTMLElement>(null)
  const working = all
    .filter((x) => shelf(t.locations[x.id]) === 'working')
    .sort((a, b) => Number(t.pins.includes(b.id)) - Number(t.pins.includes(a.id)))
  const snoozed = all.filter((x) => shelf(t.locations[x.id]) === 'snoozed')
  const settled = all.filter((x) => shelf(t.locations[x.id]) === 'settled')
  const grouped = projects.map((_, i) => working.filter((x) => x.project === i))
  const visible = t.grouped ? grouped.flatMap((rows, i) => (t.folded.includes(i) ? [] : rows)) : working
  const where = shelf(t.locations[s.id])
  useEffect(() => {
    list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
  }, [s.id, where, t.grouped, t.expanded])
  useEffect(() => {
    if (!sweep) return
    function cancel(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setSweep(undefined)
    }
    window.addEventListener('keydown', cancel, true)
    return () => window.removeEventListener('keydown', cancel, true)
  }, [sweep])
  function sweepTo(x: number, y: number) {
    if (!sweep) return
    const end = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-thread]')?.dataset.thread
    if (!end) return
    const items = { working: visible, snoozed, settled }[sweep.group]
    const ids = range(
      items.map((item) => item.id),
      sweep.ids[0],
      end,
    )
    if (ids.length) setSweep({ ...sweep, ids: ids[0] === sweep.ids[0] ? ids : ids.reverse() })
  }
  function card(item: Session) {
    const { id, project, title } = item
    const p = projects[project]
    const location = t.locations[id],
      group = shelf(location)
    const { label, icon: Glyph, target } = actions[group]
    const selected = id === s.id,
      pinned = t.pins.includes(id),
      marked = sweep?.ids.includes(id)
    const canDrag = !t.grouped && group === 'working' && !editing
    const startEdit = () => edit(id)
    const dropHint = drag?.to === id ? (drag.after ? ' below' : ' above') : ''
    return (
      <ContextMenu.Root key={id}>
        <ContextMenu.Trigger
          data-thread={id}
          className={'threadRow' + (selected ? ' selected' : '') + (marked ? ' marked' : '') + dropHint}
          onDragOver={(e) => {
            if (!drag || !canDrag || drag.from === id || t.pins.includes(drag.from) !== pinned) return
            e.preventDefault()
            const rect = e.currentTarget.getBoundingClientRect()
            dragging({ from: drag.from, to: id, after: e.clientY > rect.top + rect.height / 2 })
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (drag?.to === id) reorder(drag.from, id, !!drag.after)
            dragging(undefined)
          }}
        >
          <button
            className="thread"
            aria-current={selected}
            onClick={() => select(item)}
            onDoubleClick={startEdit}
            draggable={canDrag}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', title)
              e.dataTransfer.effectAllowed = 'move'
              dragging({ from: id })
            }}
            onDragEnd={() => dragging(undefined)}
            onKeyDown={(e) => {
              if (e.key === 'F2') {
                e.preventDefault()
                startEdit()
              }
            }}
          >
            <span className="threadMeta">
              <b className={'projectBadge badge' + project}>{badges[project]}</b>
              <span className="projectName">{p.name}</span>
              {pinned && <Pin size={12} />}
              {item.draft.trim() && <Pencil size={11} aria-label="草稿" />}
              <span className="threadStatus">
                <ThreadStatus item={item} until={typeof location === 'number' ? location : undefined} />
              </span>
            </span>
            <span className="threadTitle" title={title}>
              {title}
            </span>
            <span className="threadFoot">
              <FolderGit2 size={14} />
              {p.branch}
              <span className="spacer" />
              {terminal && project === s.project && <SquareTerminal size={13} />}
              <AgentMark model={item.model} />
            </span>
          </button>
          {editing === id && (
            <input
              autoFocus
              className="renameThread"
              aria-label="重命名会话"
              defaultValue={title}
              onFocus={(e) => e.target.select()}
              onBlur={(e) => {
                const value = e.target.value.trim()
                if (value) rename(id, value)
                edit('')
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.currentTarget.value = title
                  e.currentTarget.blur()
                }
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
          )}
          <div className="threadActions">
            {group === 'working' && !sweep && (
              <Pick
                label="稍后提醒"
                className="snooze"
                items={[15, 60, 180, 1440].map((m, i) => ({
                  label: ['15 分钟后', '1 小时后', '3 小时后', '24 小时后'][i],
                  action: () => t.move([id], Date.now() + m * 60000),
                }))}
              >
                <AlarmClock size={14} />
              </Pick>
            )}
            <button
              className="settle"
              title={label}
              aria-label={label}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary) return
                e.currentTarget.setPointerCapture(e.pointerId)
                setSweep({ group, ids: [id] })
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) sweepTo(e.clientX, e.clientY)
              }}
              onLostPointerCapture={() => setSweep(undefined)}
              onPointerUp={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId) || !sweep) return
                if (list.current?.contains(document.elementFromPoint(e.clientX, e.clientY)))
                  t.move(sweep.ids, target)
                setSweep(undefined)
              }}
              onClick={(e) => {
                if (e.detail === 0) t.move([id], target)
              }}
            >
              <Glyph size={14} />
              {label}
            </button>
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Positioner className="layer">
            <ContextMenu.Popup className="pop">
              <ContextMenu.Item onClick={startEdit}>
                <Pencil size={15} />
                重命名<small>F2</small>
              </ContextMenu.Item>
              {group === 'working' && (
                <ContextMenu.Item
                  onClick={() => t.pin(pinned ? t.pins.filter((k) => k !== id) : [id, ...t.pins])}
                >
                  {pinned ? <PinOff size={15} /> : <Pin size={15} />}
                  {pinned ? '取消置顶' : '置顶'}
                </ContextMenu.Item>
              )}
              <ContextMenu.Item onClick={() => t.move([id], target)}>
                <Glyph size={15} />
                {label}
              </ContextMenu.Item>
              <ContextMenu.Item onClick={() => newSession(project)}>
                <SquarePen size={15} />
                在此项目新建会话
              </ContextMenu.Item>
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    )
  }
  function drawer(group: 'snoozed' | 'settled', items: Session[]) {
    const opened = t.expanded.includes(group) && items.length > 0
    return (
      <>
        <button
          className="shelf"
          aria-expanded={opened}
          disabled={!items.length}
          onClick={() =>
            t.expand(opened ? t.expanded.filter((x) => x !== group) : [...t.expanded, group])
          }
        >
          {group === 'settled' ? 'Settled' : 'Snoozed'}
          <span className="spacer" />
          {items.length}
          <ChevronRight size={13} className={opened ? 'down' : ''} />
        </button>
        {opened && <div className="shelfRows">{items.map(card)}</div>}
      </>
    )
  }
  return (
    <aside className="sidebar" ref={list}>
      <div className="brand">
        <Icon label="收起侧栏 (Ctrl+B)" icon={PanelLeft} onClick={close} />
        <Brand size={20} />
        Mulehang
      </div>
      <div className="navBtns">
        <button
          className="openSearch"
          aria-label="搜索会话"
          title="搜索会话 (Ctrl+K)"
          onClick={() => show('search')}
        >
          <Search size={16} />
          搜索
        </button>
        <Pick
          label="侧栏视图"
          className={t.grouped ? 'grouped' : ''}
          items={[
            { label: '按会话整理', icon: Layers, checked: !t.grouped, action: () => t.view(false) },
            { label: '按项目排序', icon: Folder, checked: t.grouped, action: () => t.view(true) },
          ]}
        >
          <ListFilter size={16} />
        </Pick>
        <Icon icon={FolderPlus} label="选择工作目录" onClick={() => show('project')} />
        <Icon icon={SquarePen} label="新建会话" onClick={() => newSession(s.project)} />
      </div>
      <div className="listing">
        {t.grouped
          ? projects.map((p, i) => {
              const closed = t.folded.includes(i)
              return (
                <section key={p.name}>
                  <div className="folder">
                    <button
                      onClick={() => t.fold(closed ? t.folded.filter((x) => x !== i) : [...t.folded, i])}
                      aria-expanded={!closed}
                    >
                      <ChevronRight size={13} className={!closed ? 'down' : ''} />
                      <Folder size={15} />
                      {p.name}
                    </button>
                    <Icon
                      icon={Plus}
                      size={15}
                      label={'在 ' + p.name + ' 新建会话'}
                      onClick={() => newSession(i)}
                    />
                  </div>
                  {!closed && grouped[i].map(card)}
                </section>
              )
            })
          : working.map(card)}
        {!working.length && !t.grouped && (
          <button className="emptyList" onClick={() => newSession(s.project)}>
            <SquarePen size={15} />
            新建会话
          </button>
        )}
      </div>
      {snoozed.length > 0 && drawer('snoozed', snoozed)}
      {drawer('settled', settled)}
      <div className="sideBottom">
        <button onClick={() => show('settings')}>
          <Settings2 size={16} />
          设置
        </button>
        <span className="spacer" />
        {t.undo && <Icon label="撤销整理" icon={Undo2} onClick={t.restore} />}
        <button className="demo" onClick={() => show('help')}>
          <CircleHelp size={14} />
          原型指南
        </button>
      </div>
    </aside>
  )
}
