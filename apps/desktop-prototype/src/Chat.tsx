import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Globe,
  ChevronDown,
  GitBranch,
  SlidersHorizontal,
  Square,
  Terminal,
  Undo2,
  Plus,
  AtSign,
  BookOpen,
  ShieldCheck,
} from 'lucide-react'
import { efforts, models, projects, skills, type Files } from './data.ts'
import { history, waiting, type Session, type Turn } from './session.ts'
import { PermissionPicker } from './PermissionUI'
import { Icon, Pick, type Overlay } from './ui'

export type Props = {
  s: Session
  patch: (fields: Partial<Session>) => void
  file: (path: string) => void
  review: (id: string) => void
  overlay: (o: Overlay) => void
  answer: (v: string) => void
  fork: (n: Turn) => void
  send: () => void
  cancel: () => void
  files: Files
  toggleTerminal: () => void
}
export function Composer({ s, patch, send, cancel, files, overlay, toggleTerminal }: Props) {
  const field = useRef<HTMLTextAreaElement>(null)
  const p = projects[s.project]
  const nodes = history(s)
  const query = s.draft.match(/(?:^|\s)([@$/])([^\s]*)$/)
  const options = query
    ? (query[1] === '@'
        ? Object.keys(files)
        : query[1] === '$'
          ? p.trusted
            ? skills
            : []
          : ['tree', 'fork', 'clone', 'ask', 'settings', 'help']
      ).filter((t) => t.toLowerCase().includes(query[2].toLowerCase()))
    : []
  const [index, highlight] = useState(0)
  const [dismiss, hide] = useState(false)
  const show = !!query && !!options.length && !dismiss
  const choose = (option: string) => {
    const value = s.draft.slice(0, -query![2].length - 1) + query![1] + option
    patch({ draft: value + ' ' })
    field.current?.focus()
  }
  useEffect(() => {
    const el = field.current!
    el.style.height = 'auto'
    el.style.height = Math.min(140, Math.max(54, el.scrollHeight)) + 'px'
    highlight(0)
    hide(false)
  }, [s.draft, s.id])
  function insert(value: string) {
    patch({ draft: (s.draft ? s.draft.trimEnd() + ' ' : '') + value })
    setTimeout(() => field.current?.focus(), 0)
  }
  return (
    <div className="composerWrap">
      {s.queue.length > 0 && (
        <div className="queued">
          队列 · {s.queue[0]}{' '}
          <Icon
            icon={Undo2}
            label="取回排队消息"
            onClick={() =>
              patch({ draft: [s.queue[0], s.draft].filter(Boolean).join('\n'), queue: s.queue.slice(1) })
            }
          />
        </div>
      )}
      {!s.nodes.length && (
        <div className="ideas">
          {(s.mode === 'auto'
            ? ['升级依赖', '只检查依赖', '模拟审查超时']
            : ['运行测试', '升级依赖', '问我测试范围']
          ).map((t) => (
            <button key={t} onClick={() => insert(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="composer">
        {show && (
          <div className="suggest pop">
            {options.map((t, i) => (
              <button className={i === index ? 'selected' : ''} key={t} onClick={() => choose(t)}>
                {query[1]}
                {t}
              </button>
            ))}
          </div>
        )}
        <textarea
          id="composer"
          ref={field}
          rows={2}
          aria-label="消息"
          placeholder={waiting(s) ? '请先处理上方请求…' : '输入消息，@ 引用文件，/ 使用命令…'}
          value={s.draft}
          onChange={(e) => patch({ draft: e.target.value })}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (show && ['ArrowDown', 'ArrowUp', 'Tab', 'Enter', 'Escape'].includes(e.key)) {
              e.preventDefault()
              if (e.key === 'Escape') {
                e.stopPropagation()
                hide(true)
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
                highlight((index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
              else choose(options[index] ?? options[0])
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (s.draft.trim() && !waiting(s)) send()
            }
          }}
        />
        <div className="composeTools">
          <Pick
            label="添加上下文"
            side="top"
            items={[
              { label: '引用文件', icon: AtSign, action: () => insert('@') },
              { label: '使用技能', icon: BookOpen, action: () => insert('$') },
              { label: '斜杠命令', icon: Terminal, action: () => insert('/') },
            ]}
          >
            <Plus size={19} />
          </Pick>
          <span className="divider" />
          <Pick
            label="选择模型"
            side="top"
            items={models.map((model) => ({
              label: model,
              checked: model === s.model,
              action: () => patch({ model }),
            }))}
          >
            <span className="provider">
              {s.model.startsWith('Claude') ? (
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, i) => (
                    <path
                      key={i}
                      d="M10 1 V19"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      transform={'rotate(' + i * 30 + ' 10 10)'}
                    />
                  ))}
                </svg>
              ) : (
                <Globe size={15} />
              )}
            </span>
            <span className="modelName">{s.model}</span>
            <ChevronDown size={13} />
          </Pick>
          <Pick
            label="推理强度"
            side="top"
            items={efforts.map((effort) => ({
              label: effort,
              checked: effort === s.effort,
              action: () => patch({ effort }),
            }))}
          >
            <SlidersHorizontal size={13} />
            {s.effort}
            <ChevronDown size={13} />
          </Pick>
          <span className="spacer" />
          {s.running && (
            <>
              <button className="steer" onClick={() => patch({ steer: !s.steer })}>
                {s.steer ? '优先' : '排队'}
              </button>
              <Icon icon={Square} label="停止生成" onClick={cancel} />
            </>
          )}
          {(!s.running || s.draft) && (
            <Icon
              icon={ArrowUp}
              label="发送"
              className="send"
              size={18}
              disabled={!s.draft.trim() || waiting(s)}
              onClick={send}
            />
          )}
        </div>
      </div>
      <div className="status">
        <button title="当前工作目录" onClick={toggleTerminal}>
          <GitBranch size={14} />
          {p.branch}
        </button>
        <span className="spacer" />
        <PermissionPicker key={s.id} s={s} patch={patch} />
        <button onClick={() => overlay('settings')} title={p.trusted ? '项目已信任' : '项目未受信任'}>
          <ShieldCheck size={14} />
          <span className="trustLabel">{p.trusted ? '已信任' : '受限模式'}</span>
        </button>
        <button title="模拟上下文占用" onClick={() => overlay('tree')}>
          <span
            className="meter"
            style={{ '--pct': Math.min(99, nodes.length * 18) + '%' } as React.CSSProperties}
          />
          {Math.min(99, nodes.length * 18)}%
        </button>
      </div>
    </div>
  )
}
