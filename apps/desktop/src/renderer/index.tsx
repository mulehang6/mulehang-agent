import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  FolderOpen,
  Files as FilesIcon,
  GitPullRequest,
  GitFork,
  SquareTerminal,
  X,
  PanelLeft,
  Plus,
} from 'lucide-react'
import { useSession, project } from './session.ts'
import { Sidebar } from './Sidebar.tsx'
import { Timeline, Composer } from './Chat.tsx'
import { Files, Review, Settings, Tree, Console, type Panel } from './Panels.tsx'
import './style.css'
import './workbench.css'

const labels = { files: '文件', review: '变更', tree: '会话树', settings: '设置' }
/** Keep the current conversation mounted while inspecting side panels. */
function Workbench() {
  const d = useSession()
  const [panel, set] = useState<Panel>(),
    [initial, path] = useState(''),
    [run, scope] = useState<string>(),
    [consoleVisible, terminal] = useState(false),
    [sidebar, toggle] = useState(true)
  const { places, ...prefs } = d.state.prefs
  const [width, resize] = useState(prefs.width)
  useEffect(() => resize(prefs.width), [prefs.width])
  useEffect(() => {
    path('')
    scope(undefined)
    terminal(false)
    set(undefined)
  }, [d.key])
  const close = () => set(undefined)
  const file = (value: string) => {
    if (d.live) {
      path(value)
      set('files')
    }
  }
  const review = (id?: string) => {
    scope(id)
    set('review')
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.ctrlKey && e.key === 'b') {
        toggle(!sidebar)
        e.preventDefault()
      }
      if (e.ctrlKey && e.code === 'Backquote' && d.live) terminal(!consoleVisible)
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [sidebar, consoleVisible, d.live])
  return (
    <div
      className={
        'work ' +
        (prefs.light ? 'light ' : '') +
        (prefs.compact ? 'compact ' : '') +
        (sidebar ? '' : 'hide ')
      }
      style={{ '--width': width + 'px' } as React.CSSProperties}
    >
      {sidebar && <Sidebar d={d} settings={() => set('settings')} />}
      <main>
        <header>
          <button title="切换侧栏" onClick={() => toggle(!sidebar)}>
            <PanelLeft />
          </button>
          <FolderOpen />
          <span title={d.selected?.cwd}>{d.selected ? project(d.selected.cwd) : 'Pi'}</span>
          <i>/</i>
          <b>{d.live?.title || d.selected?.title || '工作台'}</b>
          <div className="spacer" />
          <button
            title="会话树"
            disabled={!d.view}
            aria-pressed={panel === 'tree'}
            onClick={() => set('tree')}
          >
            <GitFork />
          </button>
          <button
            title="终端"
            aria-pressed={consoleVisible}
            disabled={!d.live}
            onClick={() => terminal(!consoleVisible)}
          >
            <SquareTerminal />
          </button>
          <button
            title="文件"
            aria-pressed={panel === 'files'}
            disabled={!d.live}
            onClick={() => file('')}
          >
            <FilesIcon />
          </button>
          <button
            title="变更"
            aria-pressed={panel === 'review'}
            disabled={!d.live}
            onClick={() => review()}
          >
            <GitPullRequest />
          </button>
        </header>
        {d.selected ? (
          <>
            <Timeline key={d.key} d={d} file={file} review={review} />
            <Composer d={d} files={() => file('')} key={'compose' + d.key} />
          </>
        ) : (
          <div className="empty">
            <FolderOpen />
            {d.error || (d.busy ? '正在查找 Pi 会话…' : '选择项目，开始一次 Pi 会话')}
            <button disabled={d.busy} onClick={() => d.connect()}>
              <Plus />
              新建会话
            </button>
            <button disabled={d.busy} onClick={() => d.reload('choose')}>
              选择已有会话目录
            </button>
          </div>
        )}
        {consoleVisible && d.live && <Console key={d.key} d={d} close={() => terminal(false)} />}
      </main>
      {panel && (
        <div className="panel" key={d.key + panel}>
          <div
            className="sizer"
            role="separator"
            tabIndex={0}
            aria-label="面板宽度"
            aria-orientation="vertical"
            aria-valuemin={240}
            aria-valuemax={560}
            aria-valuenow={width}
            onKeyDown={async (e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const next = Math.min(560, Math.max(240, width + (e.key === 'ArrowLeft' ? 16 : -16)))
              resize(next)
              await d.act({ kind: 'prefs', ...prefs, width: next })
              await d.restore()
            }}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(Math.min(560, Math.max(240, window.innerWidth - e.clientX)))
            }}
            onPointerUp={async () => {
              await d.act({ kind: 'prefs', ...prefs, width })
              await d.restore()
            }}
          />
          <header>
            {labels[panel]}
            <button title="关闭面板" onClick={close}>
              <X />
            </button>
          </header>
          {panel === 'settings' ? (
            <Settings d={d} close={close} />
          ) : panel === 'tree' ? (
            <Tree d={d} close={close} />
          ) : panel === 'review' ? (
            <Review key={run} d={d} run={run} />
          ) : (
            <Files initial={initial} d={d} />
          )}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Workbench />)
