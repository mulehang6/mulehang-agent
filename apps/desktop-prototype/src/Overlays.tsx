import { useState } from 'react'
import {
  Check,
  Folder,
  GitFork,
  GitBranch,
  MessageSquare,
  Search,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react'
import { models, projects, skills } from './data.ts'
import { waiting, history, type Session, type Turn } from './session.ts'
import { shelf, type Placements } from './threads.ts'
import { Modal, type Overlay } from './ui'
type Options = {
  locations: Placements
  kind: Overlay
  s: Session
  all: Session[]
  close: () => void
  newSession: (i: number) => void
  select: (s: Session) => void
  branch: (n: Turn, user: boolean) => void
  patch: (p: Partial<Session>) => void
}
function Rows({ pairs }: { pairs: string[][] }) {
  return pairs.map(([k, v]) => (
    <div className="option" key={k}>
      {k}
      <small>{v}</small>
    </div>
  ))
}
export function Overlays({
  locations,
  kind,
  s,
  all,
  close,
  newSession,
  select,
  branch,
  patch,
}: Options) {
  const [q, query] = useState('')
  const [section, set] = useState('模型')
  const busy = waiting(s) || s.running
  const current = projects[s.project]
  if (!kind) return null
  const title = {
    settings: '设置',
    help: '原型指南',
    tree: '会话树',
    fork: '选择派生起点',
    search: '搜索会话',
    project: '选择工作目录',
  }[kind]
  const matches = all.filter((x) =>
    (x.title + projects[x.project].name + x.nodes.map((n) => n.prompt + n.reply).join(' '))
      .toLowerCase()
      .includes(q.toLowerCase()),
  )
  return (
    <Modal title={title} close={close}>
      {kind === 'project' &&
        projects.map((p, i) => (
          <button className="option" key={p.name} onClick={() => newSession(i)}>
            <Folder size={17} />
            {p.name}
            <small>{p.branch}</small>
            <ArrowRight size={15} />
          </button>
        ))}
      {kind === 'search' && (
        <>
          <div className="search">
            <Search size={16} />
            <input
              autoFocus
              placeholder="搜索标题、目录或消息…"
              value={q}
              onChange={(e) => query(e.target.value)}
            />
          </div>
          {matches.map((x) => (
            <button key={x.id} className="option" onClick={() => select(x)}>
              <MessageSquare size={15} />
              {x.title}
              <small>
                {{ working: '', settled: 'Settled · ', snoozed: 'Snoozed · ' }[shelf(locations[x.id])]}
                {projects[x.project].name}
              </small>
            </button>
          ))}
          {!matches.length && <p>没有找到匹配的会话。</p>}
        </>
      )}
      {(kind === 'tree' || kind === 'fork') && (
        <>
          <p>
            {busy
              ? '请先处理当前请求或停止生成。'
              : kind === 'tree'
                ? '选择用户消息可从这里改写。选择回复可回到对应分支。文件内容保持不变。'
                : '选择用户消息，复制此前的对话并在新会话中编辑该消息。'}
          </p>
          {!s.nodes.length && <p>发送第一条消息后即可查看会话树。</p>}
          {(kind === 'fork' ? history(s) : s.nodes).map((n) => (
            <div
              className="treeNode"
              key={n.id}
              style={{ marginLeft: Math.min(6, history({ ...s, leaf: n.id }).length - 1) * 15 }}
            >
              <button className="option" disabled={busy} onClick={() => branch(n, true)}>
                <GitFork size={14} />
                <span>{n.prompt}</span>
              </button>
              {kind === 'tree' && (
                <button className="option" disabled={busy} onClick={() => branch(n, false)}>
                  <GitBranch size={14} />
                  <span>{n.reply || 'Pi · 缓存更新与测试'}</span>
                  {n.id === s.leaf && <Check size={16} />}
                </button>
              )}
            </div>
          ))}
        </>
      )}
      {kind === 'settings' && (
        <>
          <div className="segmented">
            {['模型', 'Pi 配置', '扩展'].map((t) => (
              <button key={t} className={t === section ? 'selected' : ''} onClick={() => set(t)}>
                {t}
              </button>
            ))}
          </div>
          {section === '模型' ? (
            <>
              <p>为当前会话选择模型。原型使用本地数据模拟回复。</p>
              {models.map((model) => (
                <button key={model} className="option" onClick={() => patch({ model })}>
                  {model}
                  {s.model === model && <Check size={16} />}
                </button>
              ))}
            </>
          ) : section === 'Pi 配置' ? (
            <>
              <p>以下是 Pi CLI 共享路径示例。原型不会读取真实配置或密钥。</p>
              <Rows
                pairs={[
                  ['全局设置', '~/.pi/agent/settings.json'],
                  ['项目设置', current.name + '/.pi/settings.json'],
                  ['会话目录', '~/.pi/agent/sessions/'],
                  ['当前会话', 'demo-' + s.id + '.jsonl'],
                  ['项目信任', current.trusted ? '已信任' : '未信任'],
                ]}
              />
            </>
          ) : (
            <>
              <p>当前目录 · {current.name}</p>
              {!current.trusted ? (
                <p>
                  <ShieldAlert size={16} /> 当前项目尚未受信任，项目扩展与技能已停用。
                </p>
              ) : (
                <Rows
                  pairs={[
                    ['MCP · filesystem', '已连接 · 模拟'],
                    ...skills.map((t) => ['$' + t, 'Skill · 可用']),
                  ]}
                />
              )}
            </>
          )}
        </>
      )}
      {kind === 'help' && (
        <>
          <p>这是本地交互原型，所有文件、命令和回复均为模拟数据。刷新页面可还原初始状态。</p>
          <Rows
            pairs={[
              ['新建会话', '侧栏右上角的写字图标'],
              ['整理会话', '悬停点 Settle，拖过多行可批量整理'],
              ['移回主列表', '展开 Settled，点 Un-settle 或发送消息'],
              ['按项目排序', '搜索旁的视图菜单'],
              ['重命名与置顶', '双击改名，右键置顶'],
              ['搜索会话', 'Ctrl + K'],
              ['打开终端', 'Ctrl + 反引号'],
              ['切换侧栏', 'Ctrl + B'],
              ['添加审查意见', '点击变更面板的代码行'],
              ['分支操作', '/tree、/fork、/clone'],
              ['权限模式', '输入框下方切换，仅当前会话生效'],
              ['Auto 模拟审查', '升级依赖、只检查依赖、模拟审查超时'],
              ['测试审批或问答', '发送「升级依赖」或「问我测试范围」'],
              ['模拟保存冲突', '编辑文件后点 ··· → 模拟外部修改'],
            ]}
          />
        </>
      )}
    </Modal>
  )
}
