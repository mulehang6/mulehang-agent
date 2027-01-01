import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Copy,
  FolderOpen,
  GitFork,
  GitGraph,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  SquareTerminal,
} from 'lucide-react'
import { examples, before, projects } from './data.ts'
import {
  initial,
  submit,
  waiting,
  tick,
  tickMs,
  respond,
  stop,
  empty,
  navigate,
  derive,
  history,
  type Session,
  type Turn,
} from './session.ts'
import { Sidebar } from './Sidebar'
import { useThreads } from './useThreads'
import { reorder } from './threads.ts'
import { Icon, Pick, type Panel, type Overlay } from './ui'
import { Composer } from './Chat'
import { Conversation } from './Timeline'
import { Review } from './Review'
import { Overlays } from './Overlays'
import './style.css'
import './panels.css'
import './sidebar.css'
import './timeline.css'
import './toolCards.css'

import { Console } from './Console'
function App() {
  const [all, setAll] = useState(initial)
  const [active, activate] = useState(initial[0].id)
  const s = all.find((x) => x.id === active)!
  const project = projects[s.project]
  const [disks, write] = useState(examples)
  const disk = disks[s.project],
    base = s.project === 0 ? before : examples[s.project]
  const [path, setPath] = useState(Object.keys(disk)[0])
  const [edits, edit] = useState<Record<number, Record<string, { text: string; base: string }>>>({})
  const [overlay, show] = useState<Overlay>(null)
  const [panel, open] = useState<Panel>(innerWidth < 850 ? null : 'diff')
  const [turn, setTurn] = useState(initial[0].leaf)
  const [nav, collapse] = useState(innerWidth > 1010)
  const threads = useThreads()
  const [term, terminal] = useState(false)
  const [message, say] = useState('')
  const [width, resize] = useState<number>()
  const timer = useRef(0)
  useEffect(() => {
    const small = matchMedia('(max-width:1010px)')
    const narrow = matchMedia('(max-width:849px)')
    const onSmall = () => {
      if (small.matches) collapse(false)
    }
    const onNarrow = () => {
      if (narrow.matches) open(null)
    }
    small.addEventListener('change', onSmall)
    narrow.addEventListener('change', onNarrow)
    return () => {
      small.removeEventListener('change', onSmall)
      narrow.removeEventListener('change', onNarrow)
    }
  }, [])
  const live = all.some((x) => x.running)
  useEffect(() => {
    if (!live) return
    const tickId = setInterval(() => setAll((items) => items.map(tick)), tickMs)
    return () => clearInterval(tickId)
  }, [live])
  function notify(text: string) {
    say(text)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 2600)
  }
  const update = (fn: (session: Session) => Session) =>
    setAll((items) => items.map((x) => (x.id === active ? fn(x) : x)))
  const patch = (fields: Partial<Session>) => update((x) => ({ ...x, ...fields }))
  function select(x: Session) {
    activate(x.id)
    show(null)
    say('')
    setPath(Object.keys(disks[x.project])[0])
    setTurn(history(x).findLast((n) => n.review)?.id ?? '')
    threads.reveal(x.id, x.project)
    if (innerWidth <= 1010) collapse(false)
    if (innerWidth < 850) open(null)
  }
  function add(x: Session) {
    setAll((items) => [x, ...items])
    select(x)
    setTimeout(() => document.getElementById('composer')?.focus(), 0)
  }
  function newSession(i: number) {
    add(empty(i))
  }
  const toggleTerminal = () => terminal((t) => !t)
  function togglePanel() {
    open((p) => (p ? null : 'diff'))
  }
  useEffect(() => {
    function hot(e: KeyboardEvent) {
      if (overlay || e.defaultPrevented || e.isComposing || document.querySelector('[role=menu]')) return
      if (e.key === 'Escape') {
        if (term) terminal(false)
        else if (panel) open(null)
        return
      }
      if (!e.ctrlKey && !e.metaKey) return
      switch (e.key.toLowerCase()) {
        case 'k':
          show('search')
          break
        case 'b':
          collapse((v) => !v)
          break
        case 'j':
          togglePanel()
          break
        case '~':
        case String.fromCharCode(96):
          toggleTerminal()
          break
        case ',':
          show('settings')
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', hot)
    return () => window.removeEventListener('keydown', hot)
  }, [overlay, term, panel])
  function branch(n: Turn, user: boolean) {
    if (overlay === 'fork') add(derive(s, n))
    else {
      const next = navigate(s, n, user)
      patch(next)
      select(next)
    }
  }
  function clone() {
    if (s.running || waiting(s)) return notify('请先处理当前请求。')
    add(derive(s))
  }
  function send() {
    const cmd = s.draft.trim()
    if (['/tree', '/fork', '/clone', '/help', '/settings'].includes(cmd)) {
      patch({ draft: '' })
      if (cmd === '/clone') clone()
      else show(cmd.slice(1) as Overlay)
      return
    }
    if (cmd.startsWith('$') && !project.trusted) return notify('未受信任的项目中无法使用项目技能。')
    if (cmd && !waiting(s)) threads.resume(s.id, s.project)
    update((x) => submit(x, x.draft))
  }
  const file = (name: string) => {
    setPath(name)
    open('files')
  }
  const review = (id: string) => {
    setTurn(id)
    open('diff')
  }
  const props = {
    s,
    patch,
    send,
    cancel: () => update(stop),
    file,
    review,
    files: disk,
    toggleTerminal,
    answer: (value: string) => {
      threads.resume(s.id, s.project)
      update((x) => respond(x, value))
    },
    overlay: show,
    fork: (n: Turn) => add(derive(s, n)),
  }
  return (
    <main
      className={(nav ? 'nav ' : '') + (panel ? 'withPanel' : '')}
      style={{ '--review-width': width ? width + 'px' : undefined } as React.CSSProperties}
    >
      {nav && (
        <>
          <div className="scrim" onClick={() => collapse(false)} />
          <Sidebar
            all={all}
            s={s}
            threads={threads}
            select={select}
            show={show}
            newSession={newSession}
            close={() => collapse(false)}
            terminal={term}
            rename={(id, title) =>
              setAll((prev) => prev.map((item) => (item.id === id ? { ...item, title } : item)))
            }
            reorder={(from, to, after) => setAll((prev) => reorder(prev, from, to, after))}
          />
        </>
      )}
      <section className="center">
        <header>
          {!nav && <Icon label="展开侧栏 (Ctrl+B)" icon={PanelLeft} onClick={() => collapse(true)} />}
          <button className="crumb" onClick={() => show('project')}>
            <FolderOpen size={16} />
            {project.name}
          </button>
          <span className="slash">/</span>
          <h1>{s.title}</h1>
          <Pick
            label="会话操作"
            items={[
              { icon: GitGraph, label: '查看会话树', hint: '/tree', action: () => show('tree') },
              { icon: GitFork, label: '派生会话', hint: '/fork', action: () => show('fork') },
              { icon: Copy, label: '复制当前分支', hint: '/clone', action: clone },
            ]}
          >
            <MoreHorizontal size={17} />
          </Pick>
          <span className="spacer" />
          <Icon label="会话树" icon={GitGraph} onClick={() => show('tree')} />
          <Icon label="切换终端" aria-pressed={term} icon={SquareTerminal} onClick={toggleTerminal} />
          <Icon label="切换右侧面板" aria-pressed={!!panel} icon={PanelRight} onClick={togglePanel} />
        </header>
        <Conversation key={s.id + ':' + history(s)[0]?.id} {...props} />
        <Composer {...props} />
        {term && (
          <Console
            key={s.project}
            project={s.project}
            disk={disk}
            base={base}
            close={() => terminal(false)}
          />
        )}
      </section>
      {panel && (
        <>
          <div
            className="handle"
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onDoubleClick={() => resize(undefined)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(Math.max(330, innerWidth - e.clientX))
            }}
          />
          <Review
            key={s.id}
            session={s}
            panel={panel}
            setPanel={open}
            path={path}
            openFile={file}
            base={base}
            disk={disk}
            turn={turn}
            setTurn={setTurn}
            updateDisk={(p, v) =>
              write((ds) => ds.map((d, i) => (i === s.project ? { ...d, [p]: v } : d)))
            }
            note={(value) => {
              patch({ draft: [s.draft, value].filter(Boolean).join('\n') })
              if (innerWidth < 850) open(null)
              document.getElementById('composer')?.focus()
            }}
            edits={edits[s.project] ?? {}}
            edit={(p, v) =>
              edit((prev) => {
                const out = { ...prev[s.project] }
                if (v === undefined || v === disk[p]) delete out[p]
                else out[p] = { text: v, base: out[p]?.base ?? disk[p] }
                return { ...prev, [s.project]: out }
              })
            }
            notify={notify}
          />
        </>
      )}
      <Overlays
        key={overlay}
        kind={overlay}
        locations={threads.locations}
        s={s}
        all={all}
        patch={patch}
        close={() => show(null)}
        select={select}
        newSession={newSession}
        branch={branch}
      />
      {threads.undo && !message && (
        <div className="toast threadUndo" role="status">
          {threads.undo.target === 'settled'
            ? '已移入 Settled'
            : threads.undo.target === 'working'
              ? '已移回主列表'
              : '已移入 Snoozed'}{' '}
          · {threads.undo.ids.length} 条会话
          <button onClick={threads.restore}>
            撤销 <kbd>Ctrl Z</kbd>
          </button>
        </div>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
