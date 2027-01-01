import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ChevronRight,
  FileDiff,
  GitFork,
  MessageCircleQuestion,
  Quote,
  Sparkles,
} from 'lucide-react'
import { projects } from './data.ts'
import { changes, history, waiting, type Turn } from './session.ts'
import { ToolDecision } from './PermissionUI'
import { FileName, Icon, Stats } from './ui'
import type { Props } from './Chat'
import { CopyText } from './CopyText'
import { WorkLog } from './WorkLog'

/** Per-turn totals stay visible even with the file list folded. */
function ChangeSummary({ n, file, review }: { n: Turn } & Pick<Props, 'file' | 'review'>) {
  const [open, toggle] = useState(false)
  const files = changes(n.review!.base, n.review!.result)
  return (
    <div className="summary">
      <div className="sumhead">
        <button onClick={() => toggle(!open)} aria-expanded={open}>
          <ChevronRight className={open ? 'down' : ''} size={14} />
          {files.length} 个文件已更改 <Stats files={files} />
        </button>
        <button className="inspect" onClick={() => review(n.id)}>
          <FileDiff size={14} />
          查看变更
        </button>
      </div>
      {open &&
        files.map((f) => (
          <button className="sumrow" key={f.path} onClick={() => file(f.path)}>
            <FileName path={f.path} />
            <small>{f.path.slice(0, f.path.lastIndexOf('/'))}</small>
            <span className="spacer" />
            <Stats files={[f]} />
          </button>
        ))}
    </div>
  )
}

/** Keep reply text in the session so search, copy and quote see the same answer. */
function Reply({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <div className="reply" data-streaming={streaming || undefined}>
      {text.split('\n\n').map((paragraph, i) => (
        <p key={i}>
          {paragraph
            .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
            .map((part, j) =>
              j % 2 === 0 ? (
                part
              ) : part.startsWith('**') ? (
                <strong key={j}>{part.slice(2, -2)}</strong>
              ) : (
                <code key={j}>{part.slice(1, -1)}</code>
              ),
            )}
        </p>
      ))}
    </div>
  )
}

/** Stop following streaming text when the reader scrolls into older turns. */
export function Conversation({ s, review, file, answer, fork, patch }: Props) {
  const scroll = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [away, setAway] = useState(false)
  const nodes = history(s)
  const last = nodes.at(-1)
  function bottom() {
    const el = scroll.current!
    el.scrollTop = el.scrollHeight
    follow.current = true
    setAway(false)
  }
  useLayoutEffect(() => {
    bottom()
  }, [last?.id])
  useLayoutEffect(() => {
    if (follow.current) bottom()
  }, [last?.reply, last?.approval, last?.question, s.running])
  useEffect(() => {
    const el = scroll.current!
    const observer = new ResizeObserver(() => {
      if (follow.current) bottom()
      else if (el.scrollHeight - el.clientHeight - el.scrollTop < 40) bottom()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  function quote(n: Turn) {
    patch({
      draft: [
        s.draft,
        n.reply
          .split('\n')
          .map((line) => '> ' + line)
          .join('\n') + '\n',
      ]
        .filter(Boolean)
        .join('\n'),
    })
    document.getElementById('composer')?.focus()
  }
  return (
    <div className="timelineWrap">
      <div
        className="timeline"
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 40
          setAway(!follow.current)
        }}
      >
        <div className="chatInner">
          {!nodes.length && (
            <div className="welcome">
              <Sparkles size={30} />
              <h2>从哪里开始？</h2>
              <span>
                {projects[s.project].name} · {projects[s.project].branch}
              </span>
            </div>
          )}
          {nodes.map((n) => {
            const running = s.running && last === n
            return (
              <article key={n.id}>
                <div className="prompt">
                  <div className="bubble">{n.prompt}</div>
                  <div className="messageActions">
                    <CopyText label="复制消息" text={n.prompt} />
                    <Icon
                      disabled={s.running || waiting(s)}
                      label="从此处派生会话"
                      size={14}
                      icon={GitFork}
                      onClick={() => fork(n)}
                    />
                  </div>
                </div>
                <div className="response" aria-label="Pi 回复">
                  {(n.review || n.testTicks !== undefined) && (
                    <WorkLog n={n} file={file} review={review} />
                  )}
                  <ToolDecision n={n} s={s} answer={answer} />
                  {n.question && (
                    <div className="approval">
                      <strong>
                        <MessageCircleQuestion size={17} />
                        {n.question}
                      </strong>
                      <div>
                        {['仅正常流程', '包含异常与边界'].map((t) => (
                          <button className="outline" key={t} onClick={() => answer(t)}>
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {n.reply && n.approval !== 'pending' && <Reply text={n.reply} streaming={running} />}
                  {running && !n.reply && n.testTicks === undefined && (
                    <div className="working" role="status">
                      正在思考…
                    </div>
                  )}
                  {n.stop && (n.testTicks === undefined || n.reply) && (
                    <small className="stopped">已停止生成</small>
                  )}
                  {n.review && <ChangeSummary n={n} file={file} review={review} />}
                  {!!n.reply && !running && n.approval !== 'pending' && (
                    <div className="messageActions">
                      <CopyText label="复制回复" text={n.reply} />
                      <Icon label="引用回复" size={14} icon={Quote} onClick={() => quote(n)} />
                      <small>Pi · {n.model ?? s.model}</small>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </div>
      {away && <Icon className="jumpLatest" icon={ArrowDown} label="回到最新消息" onClick={bottom} />}
    </div>
  )
}
