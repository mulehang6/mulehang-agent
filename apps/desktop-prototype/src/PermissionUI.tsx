import { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Eye,
  ShieldCheck,
  ShieldQuestion,
  ShieldAlert,
  ShieldOff,
  ShieldX,
  Clock3,
  CircleCheck,
  XCircle,
} from 'lucide-react'
import { CommandCard } from './ToolCards'
import { Modal, Pick } from './ui'
import { modes, tools, type Mode } from './permissions.ts'
import { current, type Session, type Turn } from './session.ts'
import { projects } from './data.ts'

const details = {
  read: { icon: Eye, hint: '阅读和分析，不执行命令' },
  default: { icon: ShieldQuestion, hint: '需要审批时询问我' },
  auto: { icon: ShieldCheck, hint: '按任务意图自动审查' },
  full: { icon: ShieldOff, hint: '跳过常规审批' },
}

/** Permission changes apply only to future work in this session. */
export function PermissionPicker({ s, patch }: { s: Session; patch: (p: Partial<Session>) => void }) {
  const [confirm, setConfirm] = useState('')
  const Glyph = details[s.mode].icon
  const label = s.mode === 'auto' && s.blocks >= 3 ? 'Auto 暂停' : modes[s.mode]
  const locked = current(s)?.approval === 'pending' || s.running || s.queue.length > 0
  const select = (mode: Mode) => {
    if (mode === s.mode) return
    if (mode === 'full') setConfirm(s.id)
    else patch({ mode, blocks: 0 })
  }
  const badge = (
    <>
      <Glyph size={14} />
      {label}
      <ChevronDown size={12} />
    </>
  )
  if (locked)
    return (
      <button disabled title="当前请求结束后可切换权限" aria-label="权限模式">
        {badge}
      </button>
    )
  return (
    <>
      <Pick
        label="权限模式"
        side="top"
        align="end"
        className={'modePicker ' + s.mode}
        items={(Object.keys(modes) as Mode[]).map((mode) => ({
          ...details[mode],
          label: modes[mode],
          checked: s.mode === mode,
          action: () => select(mode),
        }))}
      >
        {badge}
      </Pick>
      {confirm === s.id && (
        <Modal title="为本次会话开启完全访问？" close={() => setConfirm('')}>
          <p>
            Pi 可在「{projects[s.project].name}
            」中执行命令及修改文件，跳过常规审批。项目信任限制仍然生效。此原型仅模拟执行。
          </p>
          <div className="modeConfirm">
            <button className="outline" onClick={() => setConfirm('')}>
              取消
            </button>
            <button
              className="primary"
              onClick={() => {
                patch({ mode: 'full', blocks: 0 })
                setConfirm('')
              }}
            >
              开启完全访问
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

/** Render the original verdict even if the user later changes the mode. */
export function ToolDecision({
  n,
  s,
  answer,
}: {
  n: Turn
  s: Session
  answer: (value: string) => void
}) {
  const [open, toggle] = useState(false)
  if (!n.tool || !n.approval) return null
  const tool = tools[n.tool]
  const outcome = {
    pending: { icon: ShieldQuestion, title: '允许执行这条命令吗？' },
    allowed: { icon: CircleCheck, title: n.mode === 'full' ? '完全访问 · 已执行' : '已允许执行' },
    denied: { icon: XCircle, title: '已拒绝执行' },
    automatic: { icon: ShieldCheck, title: 'Auto · 审查通过' },
    blocked: { icon: ShieldX, title: modes[n.mode ?? 'default'] + ' · 已拦截' },
    timeout: { icon: Clock3, title: 'Auto · 审查超时' },
  }[n.approval]
  const pending = n.approval === 'pending' && n.id === s.leaf
  if (!pending)
    return (
      <div className={'toolDecision verdict ' + n.approval}>
        <button aria-expanded={open} onClick={() => toggle(!open)}>
          <outcome.icon size={14} />
          <strong>{outcome.title}</strong>
          <ChevronRight className={open ? 'down' : ''} size={13} />
        </button>
        {open && (
          <CommandCard command={tool.command} status={projects[s.project].name + ' · 模拟'}>
            {n.reason}
          </CommandCard>
        )}
      </div>
    )
  return (
    <div className="approval toolDecision pending">
      <strong>
        <outcome.icon size={17} />
        {outcome.title}
        <small>{projects[s.project].name} · 模拟</small>
      </strong>
      <CommandCard command={tool.command} />
      <small>{tool.impact}</small>
      {n.reason && (n.mode !== 'default' || !projects[s.project].trusted) && (
        <small className="gold">
          <ShieldAlert size={13} /> {n.reason}
        </small>
      )}
      <div>
        <button className="outline" onClick={() => answer('拒绝')}>
          拒绝
        </button>
        <button className="primary" onClick={() => answer('允许一次')}>
          允许一次
        </button>
      </div>
    </div>
  )
}
