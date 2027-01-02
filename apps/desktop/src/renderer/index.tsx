import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  FolderOpen,
  Files as FilesIcon,
  Copy,
  Check,
  PanelBottom,
  PanelRight,
  PanelTop,
  FolderCog,
  Monitor,
  ArrowUpRight,
  FileDiff,
  GitBranch,
  SquareArrowOutUpRight,
  GitFork,
  SquareTerminal,
  X,
  PanelLeft,
  Plus,
} from 'lucide-react'
import { useSession, project } from './session.ts'
import { ProjectBadge } from './ProjectBadge.tsx'
import { Sidebar } from './Sidebar.tsx'
import { Timeline, Composer } from './Chat.tsx'
import { Files, Review, Tree, Console, type Panel } from './Panels.tsx'
import { Preferences } from './Preferences.tsx'
import './style.css'
import './workbench.css'
import './preferences.css'

const labels = { files: '文件', review: '变更', tree: '会话树', surfaces: '侧面板' }
/** Keep the current conversation mounted while inspecting side panels. */
function Workbench() {
  const d = useSession()
  const [panel, set] = useState<Panel | 'surfaces'>(),
    [initial, path] = useState(''),
    [run, scope] = useState<string>(),
    [consoleVisible, terminal] = useState(false),
    [sidebar, toggle] = useState(true)
  const [wide, setWide] = useState(() => window.innerWidth >= 1120)
  const [copied, copy] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => copy(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  const [inspector, inspect] = useState<boolean>()
  const showProject = !panel && (inspector ?? wide)
  useEffect(() => {
    const resize = () => setWide(window.innerWidth >= 1120)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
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
  const file = async (value: string) => {
    if (await d.prepare()) {
      path(value)
      set('files')
    }
  }
  const showSettings = (resources = false) =>
    window.mulehang.settings(d.key || undefined, resources).catch(() => d.setError('设置窗口打开失败'))
  const toggleTerminal = async () => {
    if (consoleVisible || (await d.prepare())) terminal(!consoleVisible)
  }
  const review = async (id?: string) => {
    if (!(await d.prepare())) return
    scope(id)
    set('review')
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        close()
        if (!wide) inspect(false)
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        void showSettings()
      }
      if (e.ctrlKey && e.key === 'b') {
        toggle(!sidebar)
        e.preventDefault()
      }
      if (e.ctrlKey && e.code === 'Backquote' && d.key) void toggleTerminal()
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [sidebar, consoleVisible, d.key, d.live, wide])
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
      {sidebar && (
        <Sidebar
          d={d}
          settings={() => showSettings()}
          collapse={() => toggle(false)}
          tree={() => set('tree')}
          usage={() => showSettings(true)}
        />
      )}
      <main>
        <header>
          {!sidebar && (
            <button title="展开侧栏" onClick={() => toggle(true)}>
              <PanelLeft />
            </button>
          )}
          {d.selected && (
            <>
              <ProjectBadge cwd={d.selected.cwd} />
              <span title={d.selected.cwd}>{project(d.selected.cwd)}</span>
              <i className="divider">/</i>
            </>
          )}
          <b>{d.live?.title || d.selected?.title || '工作台'}</b>
          <div className="spacer" />
          <div className="view-buttons">
            <button
              title="项目操作"
              disabled={!d.key}
              aria-pressed={!!d.key && showProject}
              onClick={() => {
                close()
                inspect(!showProject)
              }}
            >
              <PanelTop />
            </button>
            <button
              title="终端"
              aria-pressed={consoleVisible}
              disabled={!d.key}
              onClick={toggleTerminal}
            >
              <PanelBottom />
            </button>
            <button
              title="切换侧面板"
              aria-pressed={!!panel}
              disabled={!d.key}
              onClick={() => set(panel ? undefined : 'surfaces')}
            >
              <PanelRight />
            </button>
          </div>
        </header>
        <div className="canvas">
          <div className="conversation">
            {d.selected ? (
              <>
                <Timeline key={d.key} d={d} file={file} review={review} />
                <Composer d={d} files={() => file('')} key={'compose' + d.key} />
              </>
            ) : (
              <div className="empty">
                <div className="emblem">
                  <SquareTerminal />
                </div>
                <h1>{d.error || (d.busy ? '正在读取会话…' : '从一个项目开始')}</h1>
                <button className="primary" disabled={d.busy} onClick={() => d.connect()}>
                  <Plus />
                  新建会话
                </button>
                <button disabled={d.busy} onClick={() => d.reload('choose')}>
                  <FolderOpen />
                  选择已有会话目录
                </button>
              </div>
            )}
          </div>
          {d.selected && showProject && (
            <>
              {!wide && (
                <button
                  className="dismiss-project"
                  aria-label="收起项目操作"
                  onClick={() => inspect(false)}
                />
              )}
              <section className={'inspector' + (wide ? '' : ' floating')} aria-label="项目操作">
                <div className="machine">
                  <Monitor />
                  本机
                  <span className="spacer" />
                  <button title="选择其他会话目录" onClick={() => d.reload('choose')}>
                    <FolderCog />
                  </button>
                </div>
                <button
                  title="在 VS Code 中打开项目"
                  onClick={async () => {
                    if (await d.prepare()) await d.act({ kind: 'projectEditor', handle: d.key })
                  }}
                >
                  <SquareArrowOutUpRight />
                  在编辑器中打开
                  <ArrowUpRight className="end" />
                </button>
                <button title="文件" onClick={() => file('')}>
                  <FilesIcon />
                  项目文件
                </button>
                <hr />
                <button
                  className="copy-branch"
                  title={d.live?.branch ? '复制分支名' : '复制项目路径'}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(d.live?.branch || d.selected!.cwd)
                      copy(true)
                    } catch {
                      d.setError('无法写入剪贴板')
                    }
                  }}
                >
                  {d.live?.branch ? <GitBranch /> : <FolderOpen />}
                  <span>{d.live?.branch || project(d.selected.cwd)}</span>
                  {copied ? <Check className="end green" /> : <Copy className="end copy-icon" />}
                </button>
                <button onClick={() => set('tree')} disabled={!d.view}>
                  <GitFork />
                  会话树
                </button>
                <button title="变更" onClick={() => review()}>
                  <FileDiff />
                  变更<span className="muted">工作区</span>
                  {!!d.live?.changes.length && <span className="end">{d.live.changes.length}</span>}
                </button>
              </section>
            </>
          )}
        </div>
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
          {panel === 'surfaces' ? (
            <div className="surfaces">
              <b>打开面板</b>
              <button
                onClick={() => {
                  close()
                  void toggleTerminal()
                }}
              >
                <SquareTerminal />
                终端
              </button>
              <button onClick={() => file('')}>
                <FilesIcon />
                文件
              </button>
              <button onClick={() => review()}>
                <FileDiff />
                变更
              </button>
              <button onClick={() => set('tree')} disabled={!d.view}>
                <GitFork />
                会话树
              </button>
            </div>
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
createRoot(document.getElementById('root')!).render(
  location.hash === '#settings' ? <Preferences /> : <Workbench />,
)
