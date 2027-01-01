import { useEffect, useRef, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import highlight from 'rehype-highlight'
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  CornerDownLeft,
  FilePlus,
  Quote,
  Square,
  X,
  Check,
  Paperclip,
} from 'lucide-react'
import type { Choice, Prompt, ViewLine, Mode } from '@mulehang/contracts'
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
  return (
    <div className="tool">
      <button className="tooltitle" aria-expanded={open} onClick={() => toggle(!open)}>
        <ChevronRight />
        <b>{line.name || '工具'}</b>
        <span>{line.text}</span>
        {line.status !== '完成' && <em>{line.status}</em>}
      </button>
      {open && (
        <section>
          {line.path && <button onClick={() => file(line.path!)}>{line.path} ↗</button>}
          {line.text && <pre>{line.text}</pre>}
          {line.detail && <pre>{line.detail}</pre>}
          <button onClick={() => navigator.clipboard.writeText(line.detail || line.text)}>
            <Copy />
            复制
          </button>
        </section>
      )}
    </div>
  )
}
function Log({
  lines,
  file,
  elapsed,
}: {
  lines: ViewLine[]
  file: (path: string) => void
  elapsed?: number
}) {
  const [show, set] = useState(false)
  const body = lines.map((line, i) => <Tool key={i} line={line} file={file} />)
  return elapsed ? (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary>
        <ChevronRight />
        用时 {Math.ceil(elapsed / 1000)} 秒 · {lines.length} 项操作
      </summary>
      {show && body}
    </details>
  ) : (
    body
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
  let elapsed: number | undefined
  for (let i = start; i < lines.length; i++) {
    const line = lines[i]!
    if (line.role === 'user') elapsed = line.duration
    if (line.role === 'tool') {
      let end = i + 1
      while (lines[end]?.role === 'tool') end++
      body.push(
        <Log
          lines={lines.slice(i, end)}
          key={i}
          file={file}
          elapsed={elapsed ?? (line.run ? undefined : 0)}
        />,
      )
      i = end - 1
    } else body.push(<Message key={i} d={d} line={line} />)
    if (line.run && lines[i + 1]?.run !== line.run) {
      const changes = d.live?.changes.filter((c) => c.run === line.run)
      if (changes?.length)
        body.push(
          <button className="changes spread" key={'r' + i} onClick={() => review(line.run)}>
            <FilePlus />
            {changes.length} 个文件已变更<span>审查本轮 ↗</span>
          </button>,
        )
    }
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
    if (sending || (!d.draft.trim() && !images.length) || !live) return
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
      behavior: live.running ? (steer ? 'steer' : 'followUp') : 'prompt',
    })
    if (result.error) mark.current = null
    setSending(false)
  }
  const menu =
    d.draft.startsWith('/') && !d.draft.includes(' ')
      ? live?.commands.filter((x) => x.startsWith(d.draft)).slice(0, 6)
      : []
  return (
    <div className="composer-zone">
      {(d.error || live?.error) && (
        <button className="error" onClick={() => d.setError('')}>
          {d.error || live?.error}
        </button>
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
          placeholder={live ? '输入消息，@ 引用文件，/ 使用命令…' : '浏览模式 · 连接 Pi 后可发送消息'}
          value={d.draft}
          maxLength={128000}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && live) {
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
            if (e.target.value.endsWith('@') && live) files()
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
          {live ? (
            <>
              <select
                aria-label="模型"
                disabled={live.running}
                value={live.model}
                onChange={(e) => d.act({ kind: 'model', handle, model: e.target.value })}
              >
                {[...new Set([...live.models, live.model])].map((m) => (
                  <option key={m} value={m}>
                    {m || '未配置模型'}
                  </option>
                ))}
              </select>
              <select
                aria-label="思考强度"
                disabled={live.running}
                value={live.level}
                onChange={(e) =>
                  d.act({ kind: 'model', handle, model: live.model, thinking: e.target.value })
                }
              >
                {live.levels.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <span className="spacer" />
              {live.running && (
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
                disabled={sending || (!d.draft.trim() && !images.length)}
                onClick={submit}
              >
                {live.running ? <CornerDownLeft /> : <ArrowUp />}
              </button>
            </>
          ) : (
            <>
              <span className="spacer" />
              <button disabled={d.busy} className="primary" onClick={() => d.connect('default')}>
                {d.busy ? '连接中…' : '连接 Pi'}
              </button>
            </>
          )}
        </div>
      </div>
      <div className="bar meta">
        <span title={d.selected?.cwd}>{live?.branch || projectName(d.selected?.cwd)}</span>
        <span className="spacer" />
        <select
          disabled={d.busy || live?.running}
          aria-label="权限模式"
          value={live?.mode ?? ''}
          onChange={(e) => d.connect(e.target.value as Mode)}
        >
          {!live && (
            <option value="" disabled>
              浏览模式
            </option>
          )}
          {Object.entries(modes).map(([v, label]) => (
            <option value={v} key={v}>
              {label}
            </option>
          ))}
        </select>
        {live?.usage != null && <span>{Math.round(live.usage)}%</span>}
      </div>
    </div>
  )
}
function projectName(cwd?: string) {
  return cwd?.split(/[\\/]/).at(-1) ?? ''
}
