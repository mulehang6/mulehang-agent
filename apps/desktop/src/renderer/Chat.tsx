import { useEffect, useRef, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import highlight from 'rehype-highlight'
import {
  ArrowDown,
  Eye,
  Search,
  SquareTerminal,
  FilePenLine,
  Wrench,
  ShieldCheck,
  LoaderCircle,
  ArrowUp,
  ChevronRight,
  Copy,
  CornerDownLeft,
  Quote,
  Square,
  X,
  Check,
  Paperclip,
} from 'lucide-react'
import type { Choice, Prompt, ViewLine, Mode } from '@mulehang/contracts'
import { ChangeSummary } from './ChangeSummary.tsx'
import { turns, elapsedTime } from './turns.ts'
import { modes, type Desk } from './session.ts'

/** Untrusted Markdown cannot inject HTML, remote images or links that navigate the window. */
function Message({ line, d }: { line: ViewLine; d: Desk }) {
  const [copied, setCopied] = useState(false)
  function copy(text: string) {
    void navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  return (
    <div className={'message ' + line.role}>
      {line.role === 'user' ? (
        line.text
      ) : (
        <Markdown
          skipHtml
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[highlight]}
          components={{
            img: ({ alt }) => <span>[{alt || '图片'}]</span>,
            a: ({ children, href }) => (
              <span className="accent" title={href}>
                {children}
              </span>
            ),
            pre: ({ children }) => (
              <div className="snippet">
                <button
                  title="复制代码"
                  onClick={(e) => copy(e.currentTarget.nextElementSibling?.textContent ?? '')}
                >
                  <Copy />
                </button>
                <pre>{children}</pre>
              </div>
            ),
          }}
        >
          {line.text}
        </Markdown>
      )}
      <div className="message-actions">
        <button title="复制" onClick={() => copy(line.text)}>
          {copied ? <Check /> : <Copy />}
        </button>
        <button
          title="引用到草稿"
          onClick={() => d.edit(d.draft + '\n> ' + line.text.replaceAll('\n', '\n> ') + '\n')}
        >
          <Quote />
        </button>
      </div>
    </div>
  )
}
/** Mount tool bodies only when explicitly expanded. */
function Tool({ line, file }: { line: ViewLine; file: (path: string) => void }) {
  const [open, toggle] = useState(false)
  const name = line.name || line.text.replace(/^失败 · /, '')
  const Icon =
    name === 'read'
      ? Eye
      : name === 'bash'
        ? SquareTerminal
        : ['grep', 'find', 'ls'].includes(name)
          ? Search
          : ['write', 'edit'].includes(name)
            ? FilePenLine
            : Wrench
  const labels: Record<string, string> = {
    read: '读取',
    ls: '列出目录',
    grep: '搜索',
    find: '查找',
    edit: '编辑',
    write: '写入',
    bash: '运行',
  }
  const failed = line.status === '失败' || line.text.startsWith('失败 · ')
  return (
    <div className="tool">
      <button className="tooltitle" aria-expanded={open} onClick={() => toggle(!open)}>
        <Icon />
        <b>{labels[name] || name}</b>
        {line.name && <span>{line.text}</span>}
        {failed ? <em>失败</em> : line.status && line.status !== '完成' && <small>{line.status}</small>}
        <ChevronRight className="chevron" />
      </button>
      {open && (
        <section>
          {line.path && <button onClick={() => file(line.path!)}>{line.path} ↗</button>}
          {line.text && <pre>{line.text}</pre>}
          {line.detail && <pre className={line.status === '失败' ? 'failure' : ''}>{line.detail}</pre>}
          <button onClick={() => navigator.clipboard.writeText(line.detail || line.text)}>
            <Copy />
            复制
          </button>
        </section>
      )}
    </div>
  )
}
function Activity({
  lines,
  file,
  d,
  elapsed,
}: {
  lines: ViewLine[]
  file: (path: string) => void
  d: Desk
  elapsed?: number
}) {
  const [expanded, set] = useState(false)
  const failed = lines.some((l) => l.status === '失败' || l.text.startsWith('失败 · '))
  const label =
    elapsed != null
      ? '用时 ' + elapsedTime(elapsed)
      : lines.filter((l) => l.role === 'tool').length + ' 项操作'
  return (
    <div className="activity">
      <button onClick={() => set(!expanded)} aria-expanded={expanded}>
        {label}
        {failed && <em>有操作失败</em>}
        <ChevronRight className="chevron" />
      </button>
      {expanded &&
        lines.map((line, i) =>
          line.role === 'tool' ? (
            <Tool key={i} line={line} file={file} />
          ) : (
            <Message key={i} d={d} line={line} />
          ),
        )}
    </div>
  )
}
export function Timeline({
  d,
  file,
  review,
}: {
  d: Desk
  file: (path: string) => void
  review: (run?: string) => void
}) {
  const scroller = useRef<HTMLElement>(null)
  const [follow, setFollow] = useState(true),
    [limit, more] = useState(150)
  const lines = d.view?.lines ?? []
  useEffect(() => {
    const el = scroller.current
    if (el && follow) el.scrollTop = el.scrollHeight
  }, [d.view, follow])
  const body: ReactNode[] = []
  const start = Math.max(0, lines.length - limit)
  for (const { index, user, entries, activity, run, active } of turns(lines, start, !!d.live?.running)) {
    if (user) body.push(<Message key={'u' + index} d={d} line={user} />)
    if (activity.length)
      body.push(
        <Activity key={'a' + index} d={d} lines={activity} file={file} elapsed={user?.duration} />,
      )
    else if (user?.duration != null && !active && entries.length)
      body.push(
        <div className="activity elapsed" key={'e' + index}>
          用时 {elapsedTime(user.duration)}
        </div>,
      )
    entries.forEach((line, i) => {
      const key = index + '-' + i
      body.push(
        line.role === 'tool' ? (
          <Tool key={key} line={line} file={file} />
        ) : (
          <Message key={key} d={d} line={line} />
        ),
      )
    })
    const changes = run ? d.live?.changes.filter((c) => c.run === run) : undefined
    if (changes?.length)
      body.push(
        <ChangeSummary changes={changes} key={'r' + index} file={file} review={() => review(run)} />,
      )
  }
  return (
    <article
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget
        setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 42)
      }}
    >
      <div className="timeline">
        {start > 0 && (
          <button
            onClick={() => {
              setFollow(false)
              more(limit + 150)
            }}
          >
            显示更早的消息
          </button>
        )}
        {body}
        {d.live?.running && <small className="accent">{d.live.stage}…</small>}
        {!body.length && !d.live?.running && <p>{d.view ? '此分支还没有消息' : '正在读取会话…'}</p>}
      </div>
      {!follow && (
        <button className="bottom" title="回到最新" onClick={() => setFollow(true)}>
          <ArrowDown />
        </button>
      )}
    </article>
  )
}
/** Extension questions remain distinct from tool permission choices. */
function Question({ item, d }: { item: Choice; d: Desk }) {
  const [text, set] = useState('')
  const answer = (value: string | null) =>
    d.act({ kind: 'answer', handle: d.key, id: item.id, answer: value })
  return (
    <section className="question">
      <b>{item.title}</b>
      <pre>{item.message}</pre>
      {item.input && (
        <input autoFocus placeholder="你的回答" value={text} onChange={(e) => set(e.target.value)} />
      )}
      <div className="bar">
        <button onClick={() => answer(null)}>拒绝 / 取消</button>
        {item.input ? (
          <button className="primary" onClick={() => answer(text)}>
            提交
          </button>
        ) : (
          item.options?.map((v, i) => (
            <button className="primary" key={i} onClick={() => answer(v)}>
              {v}
            </button>
          ))
        )}
      </div>
    </section>
  )
}
export function Composer({ d, files }: { d: Desk; files: () => void }) {
  const { live, key: handle } = d
  const [images, attach] = useState<Prompt['images']>([])
  const [sending, setSending] = useState(false)
  const [steer, setSteer] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const mark = useRef<{ id: string; text: string } | null>(null)
  useEffect(() => {
    if (mark.current && live?.accepted === mark.current.id) {
      if (mark.current.text === d.draft) d.edit('')
      mark.current = null
      attach([])
      void d.restore()
    }
  }, [live?.accepted])
  function add(file?: File) {
    if (!file) return
    if (file.size > 2900000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      d.setError('请使用小于 2.9 MB 的 PNG、JPEG 或 WebP')
      return
    }
    const reader = new FileReader()
    reader.onload = () =>
      attach((old) =>
        [
          ...old,
          {
            data: String(reader.result).split(',')[1]!,
            mimeType: file.type as Prompt['images'][number]['mimeType'],
          },
        ].slice(0, 3),
      )
    reader.readAsDataURL(file)
  }
  async function submit() {
    if (sending || d.busy || (!d.draft.trim() && !images.length)) return
    d.setError('')
    setSending(true)
    const requestId = crypto.randomUUID()
    mark.current = { id: requestId, text: d.draft }
    const result = await d.act({
      kind: 'submit',
      handle,
      requestId,
      text: d.draft,
      images,
      behavior: live?.running ? (steer ? 'steer' : 'followUp') : 'prompt',
    })
    if (!result.handle) mark.current = null
    setSending(false)
  }
  const menu =
    d.draft.startsWith('/') && !d.draft.includes(' ')
      ? live?.commands.filter((x) => x.startsWith(d.draft)).slice(0, 6)
      : []
  return (
    <div className="composer-zone">
      {(d.error || live?.error) && (
        <div role="alert" className="error">
          {d.error || live?.error}
          {!live?.running && /载入|外部|进程退出/.test(d.error || live?.error || '') ? (
            <button onClick={() => d.recover()}>重新载入</button>
          ) : (
            d.error && (
              <button title="关闭提示" onClick={() => d.setError('')}>
                <X />
              </button>
            )
          )}
        </div>
      )}
      {live?.pending.map((item) => (
        <Question key={item.id} item={item} d={d} />
      ))}
      {!!live?.queue.length && <small>队列 · {live.queue.join(' ／ ').slice(0, 100)}</small>}
      {menu?.map((item) => (
        <button key={item} onClick={() => d.edit(item + ' ')}>
          {item}
        </button>
      ))}
      <div className="composer">
        {images.map((img, i) => (
          <button key={i} onClick={() => attach(images.filter((x) => x !== img))}>
            图片 {i + 1}
            <X />
          </button>
        ))}
        <textarea
          aria-label="消息"
          placeholder="输入消息，@ 引用文件，/ 使用命令"
          value={d.draft}
          maxLength={128000}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void submit()
            }
          }}
          onPaste={(e) => {
            const image = e.clipboardData.files[0]
            if (image) {
              e.preventDefault()
              add(image)
            }
          }}
          onChange={(e) => {
            d.edit(e.target.value)
            if (e.target.value.endsWith('@')) files()
            if (e.target.value === '/' && !live) void d.prepare()
          }}
        />
        <div className="bar">
          <input
            hidden
            type="file"
            ref={input}
            accept="image/png,image/webp,image/jpeg"
            onChange={(e) => {
              add(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button title="添加图片" onClick={() => input.current?.click()}>
            <Paperclip />
          </button>
          <span className="spacer" />
          <i className="pi-mark" title="Pi">
            π
          </i>
          {live ? (
            <>
              <select
                aria-label="模型"
                disabled={live.running}
                title={
                  live.model + (live.usage != null ? ' · 上下文 ' + Math.round(live.usage) + '%' : '')
                }
                value={live.model}
                onChange={(e) => d.act({ kind: 'model', handle, model: e.target.value })}
              >
                {[...new Set([...live.models, live.model])].map((m) => (
                  <option key={m} value={m}>
                    {m.slice(m.indexOf('/') + 1) || '未配置模型'}
                  </option>
                ))}
              </select>
              <select
                title="思考强度"
                aria-label="思考强度"
                disabled={live.running}
                value={live.level}
                onChange={(e) =>
                  d.act({ kind: 'model', handle, model: live.model, thinking: e.target.value })
                }
              >
                {live.levels.map((x) => (
                  <option key={x} value={x}>
                    {x === 'off' ? '不思考' : x}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <button
              className="default-model"
              disabled={sending}
              title="选择模型"
              onClick={async () => {
                if (await d.prepare())
                  requestAnimationFrame(() => {
                    const select = document.querySelector<HTMLSelectElement>('[aria-label="模型"]')
                    if (!select || select.disabled) return
                    select.focus()
                    if (navigator.userActivation.isActive) select.showPicker()
                  })
              }}
            >
              默认模型
            </button>
          )}
          <label className="permissions" title={modes[live?.mode ?? 'default'] + ' · 权限模式'}>
            <ShieldCheck />
            {live && live.mode !== 'default' && <small>{modes[live.mode]}</small>}
            <select
              disabled={d.busy || sending || live?.running}
              aria-label="权限模式"
              value={live?.mode ?? 'default'}
              onChange={(e) => d.connect(e.target.value as Mode)}
            >
              {Object.entries(modes).map(([v, label]) => (
                <option value={v} key={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          {live?.running && (
            <>
              <button onClick={() => setSteer(!steer)}>{steer ? '引导' : '排队'}</button>
              <button title="停止" onClick={() => d.act({ kind: 'stop', handle })}>
                <Square />
              </button>
            </>
          )}
          <button
            className="send"
            title="发送"
            disabled={d.busy || sending || (!d.draft.trim() && !images.length)}
            onClick={submit}
          >
            {sending ? <LoaderCircle /> : live?.running ? <CornerDownLeft /> : <ArrowUp />}
          </button>
        </div>
      </div>
    </div>
  )
}
