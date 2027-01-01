import { useState, useEffect, useRef, useMemo } from 'react'
import {
  ChevronLeft,
  File,
  Folder,
  Link,
  SquareArrowOutUpRight,
  RefreshCw,
  Save,
  X,
  Plus,
} from 'lucide-react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { diffLines } from 'diff'
import type { Change, Entry, FileView } from '@mulehang/contracts'
import { api, type Desk } from './session.ts'

export type Panel = 'tree' | 'settings' | 'review' | 'files'
type Props = { d: Desk; close: () => void }
type Edit = { file: FileView; text: string }
const buffers = new Map<string, Edit>()
/** Editor buffers survive switching panels and sessions. Never replace a dirty buffer on conflict. */
export function Files({ d, initial }: { d: Desk; initial: string }) {
  const handle = d.key
  const [path, setPath] = useState(''),
    [items, list] = useState<Entry[]>([]),
    [doc, show] = useState<Edit | undefined>(buffers.get(handle))
  const [disk, compare] = useState<FileView>()
  const [creating, create] = useState(false),
    [filename, nameFile] = useState('')
  async function beginFile() {
    if (!filename.trim()) return
    const name = [path, filename].filter(Boolean).join('/')
    const { file } = await d.act({ kind: 'read', path: name, handle })
    if (!file) return
    if (file.version !== 'missing') {
      d.setError('同名文件已存在')
      return
    }
    select({ file, text: '' })
    create(false)
    nameFile('')
  }
  const [conflict, warn] = useState(false)
  const select = (value?: Edit) => {
    show(value)
    compare(undefined)
    warn(false)
    if (value) buffers.set(handle, value)
    else buffers.delete(handle)
  }
  async function browse(folder: string) {
    const result = await d.act({ kind: 'files', path: folder, handle })
    if (result.entries) {
      setPath(folder)
      list(result.entries)
    }
  }
  async function load(name: string) {
    const { file } = await d.act({ kind: 'read', path: name, handle })
    if (file) select({ file, text: file.text })
  }
  useEffect(() => {
    void browse('')
    if (initial && (!doc || doc.text === doc.file.text)) void load(initial)
  }, [initial])
  const dirty = !!doc && (doc.file.version === 'missing' || doc.text !== doc.file.text)
  async function save() {
    if (!doc) return
    const result = await d.act({
      kind: 'save',
      path: doc.file.path,
      text: doc.text,
      version: doc.file.version,
      handle,
    })
    if (result.file) select({ file: result.file, text: result.file.text })
    if (result.error === 'CONFLICT') {
      warn(true)
      compare((await d.act({ kind: 'read', path: doc.file.path, handle })).file)
    }
  }
  if (doc)
    return (
      <div className="editor">
        <div className="bar">
          <button title="返回目录" disabled={dirty} onClick={() => select()}>
            <ChevronLeft />
          </button>
          <b title={doc.file.path}>
            {dirty ? '● ' : ''}
            {doc.file.path}
          </b>
          <span className="spacer" />
          <button
            title="引用"
            onClick={() => d.edit(d.draft.replace(/@$/, '') + '@' + doc.file.path + ' ')}
          >
            <Link />
          </button>
          <button
            title="在 VS Code 打开"
            onClick={() => d.act({ kind: 'external', handle, path: doc.file.path })}
          >
            <SquareArrowOutUpRight />
          </button>
          <button title="保存" disabled={!dirty || conflict} onClick={save}>
            <Save />
          </button>
        </div>
        {dirty && (
          <div className="bar">
            <button onClick={() => warn(true)}>放弃编辑…</button>
            {conflict && (
              <button onClick={() => (doc.file.version === 'missing' ? select() : load(doc.file.path))}>
                {doc.file.version === 'missing' ? '确认放弃新文件' : '确认重新加载磁盘版本'}
              </button>
            )}
            {conflict && !disk && <button onClick={() => warn(false)}>取消</button>}
          </div>
        )}
        {disk && (
          <div className="compare">
            <small>磁盘版本 · 草稿保留在下方</small>
            <pre>{disk.text}</pre>
            <button
              onClick={() => {
                show({ ...doc, file: disk })
                buffers.set(handle, { ...doc, file: disk })
                warn(false)
                compare(undefined)
              }}
            >
              用磁盘版本作为新基线，保留草稿
            </button>
          </div>
        )}
        <textarea
          spellCheck={false}
          value={doc.text}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
              e.preventDefault()
              if (dirty && !conflict) void save()
            }
          }}
          onChange={(e) => {
            const value = {
              file: doc.file,
              text: doc.file.text.includes('\r\n')
                ? e.target.value.replace(/\r?\n/g, '\r\n')
                : e.target.value,
            }
            buffers.set(handle, value)
            show(value)
          }}
        />
      </div>
    )
  return (
    <div className="scroll">
      <div className="bar">
        <button disabled={!path} onClick={() => browse(path.split('/').slice(0, -1).join('/'))}>
          <ChevronLeft />
        </button>
        <b>{path || '项目目录'}</b>
        <span className="spacer" />
        <button title="新建文件" onClick={() => create(!creating)}>
          <Plus />
        </button>
        <button title="刷新目录" onClick={() => browse(path)}>
          <RefreshCw />
        </button>
      </div>
      {creating && (
        <div className="bar">
          <input
            autoFocus
            placeholder="输入相对文件名"
            value={filename}
            onChange={(e) => nameFile(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void beginFile()
            }}
          />
          <button onClick={beginFile}>创建</button>
        </div>
      )}
      {items.map((item) => (
        <div className="bar entry" key={item.path}>
          <button onClick={() => (item.directory ? browse(item.path) : load(item.path))}>
            {item.directory ? <Folder /> : <File />}
            <b>{item.path.split('/').at(-1)}</b>
          </button>
          <button
            title="引用到草稿"
            onClick={() => d.edit(d.draft.replace(/@$/, '') + '@' + item.path + ' ')}
          >
            <Link />
          </button>
        </div>
      ))}
    </div>
  )
}

/** Capture the side and exact snippet of a diff comment before adding it to a draft. */
function Patch({ change, d }: { change: Change; d: Desk }) {
  const [show, toggle] = useState(false),
    [line, pick] = useState(''),
    [comment, edit] = useState('')
  const anchor = useRef<{ side: string; number: number } | undefined>(undefined)
  function selectLine(old: number | string, next: number | string, text: string, extend: boolean) {
    const side = next ? '新行' : '旧行',
      number = Number(next || old)
    const start = extend && anchor.current?.side === side ? anchor.current.number : number
    const low = Math.min(start, number),
      high = Math.max(start, number)
    const snippet =
      low === high
        ? text
        : (next ? change.after : change.before)
            .split('\n')
            .slice(low - 1, high)
            .join('\n')
    pick(side + low + (low !== high ? '–' + high : '') + ' · ' + snippet.slice(0, 500))
    anchor.current = { side, number: start }
  }
  const chunks = useMemo(
    () => diffLines(change.before, change.after, { timeout: 150, maxEditLength: 3000 }),
    [change],
  )
  const count = (key: 'added' | 'removed') =>
    chunks?.filter((c) => c[key]).reduce((s, c) => s + c.count, 0) ?? 0
  let a = 0,
    b = 0
  async function quote() {
    const result = await d.act({ kind: 'read', path: change.path, handle: d.key })
    if (!result.file) return
    const stale = result.file.text !== change.after
    d.edit(
      d.draft +
        '\n' +
        (stale ? '[文件已变化，请重新核对] ' : '') +
        '@' +
        change.path +
        ' · ' +
        (stale ? '快照' : result.file.version.slice(0, 10)) +
        ' ' +
        line +
        '\n' +
        comment +
        '\n',
    )
    pick('')
    edit('')
    anchor.current = undefined
  }
  return (
    <section className="patch">
      <button className="spread" onClick={() => toggle(!show)}>
        <b>{change.path}</b>
        <span className="green">+{count('added')}</span>
        <em>−{count('removed')}</em>
      </button>
      {show &&
        (change.unavailable || !chunks ? (
          <p>文件过大或无法以文本比较</p>
        ) : (
          <>
            <div className="hunks">
              {chunks.map((chunk, index) => {
                const previous = a,
                  following = b
                if (!chunk.added) a += chunk.count
                if (!chunk.removed) b += chunk.count
                const all = chunk.value.replace(/\n$/, '').split('\n')
                const range = all.length > 2500 ? [...all.slice(0, 1250), ...all.slice(-1250)] : all
                return range.map((text, i) => {
                  const position = all.length > 2500 && i >= 1250 ? all.length - 2500 + i : i
                  const old = chunk.added ? '' : previous + position + 1,
                    next = chunk.removed ? '' : following + position + 1
                  return (
                    <div key={index + '-' + i}>
                      {all.length > 2500 && i === 1250 && <small>折叠了 {all.length - 2500} 行</small>}
                      <button
                        title="点击评论，Shift 点击选择范围"
                        className={chunk.added ? 'plus' : chunk.removed ? 'minus' : ''}
                        onClick={(e) => selectLine(old, next, text, e.shiftKey)}
                      >
                        <i>{old}</i>
                        <i>{next}</i>
                        {text || ' '}
                      </button>
                    </div>
                  )
                })
              })}
            </div>
            {line && (
              <div className="question">
                <b>{line}</b>
                <textarea
                  value={comment}
                  placeholder="写下行评…"
                  onChange={(e) => edit(e.target.value)}
                />
                <button onClick={quote}>加入对话草稿</button>
              </div>
            )}
          </>
        ))}
    </section>
  )
}
export function Review({ d, run }: { d: Desk; run?: string }) {
  const [changes, show] = useState<Change[]>([]),
    [scope, choose] = useState(run ?? '')
  const captured = d.live?.changes ?? []
  const turns = [...new Set(captured.map((c) => c.run))].reverse()
  async function refresh() {
    show((await d.act({ kind: 'changes', handle: d.key })).changes ?? [])
  }
  useEffect(() => {
    if (!scope) void refresh()
  }, [scope])
  const list = scope ? captured.filter((c) => c.run === scope) : changes
  return (
    <div className="scroll">
      <div className="bar">
        <select value={scope} onChange={(e) => choose(e.target.value)}>
          <option value="">工作区变更 · HEAD</option>
          {turns.map((r, i) => (
            <option key={r} value={r}>
              第 {turns.length - i} 组写入快照
            </option>
          ))}
        </select>
        <button disabled={!!scope} onClick={refresh}>
          <RefreshCw />
        </button>
      </div>
      <small>
        {scope ? '仅包含受控写入，命令产生的更改请查看工作区。' : '包含现有修改和其他会话的改动。'}
      </small>
      {list.map((c, i) => (
        <Patch key={scope + c.path + i} change={c} d={d} />
      ))}
      {!list.length && <p>没有可展示的变更</p>}
    </div>
  )
}

export function Tree({ d, close }: Props) {
  const [name, setName] = useState(d.live?.title || d.selected?.title || '')
  return (
    <div className="scroll">
      <div className="bar">
        <input value={name} onChange={(e) => setName(e.target.value)} />
        <button disabled={!d.live || d.live.running} onClick={() => d.tree('rename', name)}>
          重命名
        </button>
      </div>
      <button
        disabled={!d.live || d.live.running || !d.view?.leaf}
        onClick={() => d.tree('clone', d.view!.leaf!)}
      >
        复制当前分支
      </button>
      {d.view?.tree?.map((n) => (
        <section className="node" key={n.id}>
          <small>
            {n.parent || '根'} → {n.id}
            {n.id === d.view?.leaf && ' · 当前节点'}
          </small>
          <b>{n.title}</b>
          <div className="bar">
            <button
              disabled={!d.live || d.live.running}
              onClick={() => {
                void d.tree('navigate', n.id)
                close()
              }}
            >
              切换至此
            </button>
            {n.user && (
              <button disabled={!d.live || d.live.running} onClick={() => d.tree('fork', n.id)}>
                从这里派生
              </button>
            )}
          </div>
        </section>
      ))}
    </div>
  )
}
export function Settings({ d }: Props) {
  const { places, ...prefs } = d.state.prefs
  async function change(options: Partial<typeof prefs>) {
    await d.act({ kind: 'prefs', ...prefs, ...options })
    await d.restore()
  }
  return (
    <div className="scroll settings">
      <h3>工作台</h3>
      <button onClick={() => change({ light: !prefs.light })}>
        外观 · {prefs.light ? '浅色' : '深色'}
      </button>
      <button onClick={() => change({ compact: !prefs.compact })}>
        密度 · {prefs.compact ? '紧凑' : '标准'}
      </button>
      <button onClick={() => change({ group: !prefs.group })}>
        会话排序 · {prefs.group ? '按项目' : '最近使用'}
      </button>
      <h3>Pi 资源与模型</h3>
      <small>使用 Pi CLI 的模型和认证配置。更改资源后断开并重连以重新加载。</small>
      {!d.live ? (
        <p>连接 Pi 后查看资源</p>
      ) : (
        <>
          <p>
            {d.live.models.length
              ? '可用模型 ' + d.live.models.length + ' 个'
              : '未发现可用模型，请先通过 Pi CLI 配置'}
          </p>
          {d.live.resources.map((v, i) => (
            <div key={i}>{v}</div>
          ))}
          <button
            disabled={d.live.running}
            onClick={async () => {
              await d.act({ kind: 'release', handle: d.key })
              await d.reload()
            }}
          >
            断开 Pi 并关闭终端
          </button>
        </>
      )}
    </div>
  )
}

/** User shell is independent of model approvals. Reattach to bounded main-process scrollback. */
export function Console({ d, close }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const terms = d.state.terms[d.key] ?? []
  const [active, set] = useState(terms[0]?.tab)
  const tab = terms.find((x) => x.tab === active) ?? terms[0]
  const handle = d.key
  async function add() {
    const id = crypto.randomUUID()
    const result = await d.act({ kind: 'terminal', action: 'open', tab: id, handle })
    if (!result.error) {
      await d.restore()
      set(id)
    }
  }
  useEffect(() => {
    if (!host.current || !tab) return
    const terminal = new Terminal({
      fontSize: 13,
      fontFamily: 'Consolas, monospace',
      theme: { background: '#111215' },
      scrollback: 3000,
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(host.current)
    const id = tab.tab
    const off = api.watch((e) => {
      if (e.type === 'terminal' && e.handle === handle && e.term.tab === id) terminal.write(e.term.text)
    })
    terminal.write(tab.text)
    terminal.onData((text) => {
      if (!tab.closed) void api.act({ kind: 'terminal', action: 'write', handle, tab: id, text })
    })
    terminal.onResize(
      ({ cols, rows }) =>
        void api.act({ kind: 'terminal', action: 'resize', tab: id, cols, rows, handle }),
    )
    const observer = new ResizeObserver(() => fit.fit())
    observer.observe(host.current)
    terminal.focus()
    return () => {
      observer.disconnect()
      off()
      terminal.dispose()
    }
  }, [tab?.tab])
  return (
    <div className="console">
      <div className="bar">
        {terms.map((t, i) => (
          <button key={t.tab} aria-pressed={tab === t} onClick={() => set(t.tab)}>
            终端 {i + 1}
            {t.closed ? ' · 已退出' : ''}
          </button>
        ))}
        <button onClick={add}>
          <Plus />
          新终端
        </button>
        <span className="spacer" />
        <b>{d.selected?.cwd}</b>
        {tab && (
          <button
            onClick={async () => {
              await d.act({ kind: 'terminal', action: 'close', handle, tab: tab.tab })
              await d.restore()
            }}
          >
            结束
          </button>
        )}
        <button onClick={close}>
          <X />
        </button>
      </div>
      <div className="pty" ref={host} />
    </div>
  )
}
