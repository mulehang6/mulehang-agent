import {
  demoProposal,
  reviewProposal,
  tools,
  type Mode,
  type Decision,
  type Proposal,
} from './permissions.ts'
import { after, before, models, projects, seeds, type Files } from './data.ts'

/** Duration of the simulated test command before the first reply token. */
export const testRunTicks = 14
export const tickMs = 110

export type Turn = {
  id: string
  model?: string
  parent: string
  prompt: string
  reply: string
  review?: { base: Files; result: Files }
  testTicks?: number
  stop?: boolean
  approval?: Decision['approval']
  tool?: Proposal['tool']
  reason?: string
  mode?: Mode
  question?: string
}
export type Session = {
  id: string
  project: number
  title: string
  when: string
  draft: string
  nodes: Turn[]
  leaf: string
  model: string
  effort: string
  running: boolean
  queue: string[]
  steer: boolean
  mode: Mode
  blocks: number
}
let serial = 0
const uid = () => String(++serial)
export function empty(project: number, title = '新会话'): Session {
  return {
    id: uid(),
    project,
    title,
    when: '现在',
    draft: '',
    nodes: [],
    leaf: '',
    model: models[0],
    effort: '高',
    running: false,
    queue: [],
    steer: false,
    mode: 'default',
    blocks: 0,
  }
}
export const initial = seeds.map(([project, title, when, prompt, reply], index) => {
  const s = empty(project, title)
  s.when = when
  const node: Turn = { id: uid(), model: s.model, parent: '', prompt, reply }
  if (index === 0) node.review = { base: before, result: after }
  if (index === 1) Object.assign(node, { approval: 'pending', tool: 'upgrade', mode: 'default' })
  s.leaf = node.id
  s.nodes = [node]
  return s
})

export function history(s: Session) {
  const chain: Turn[] = []
  const byId = new Map(s.nodes.map((n) => [n.id, n]))
  let node = byId.get(s.leaf)
  while (node) {
    chain.unshift(node)
    node = byId.get(node.parent)
  }
  return chain
}
export const current = (s: Session) => s.nodes.find((n) => n.id === s.leaf)
export const waiting = (s: Session) => current(s)?.approval === 'pending' || !!current(s)?.question
export function changeLeaf(s: Session, patch: Partial<Turn>) {
  return { ...s, nodes: s.nodes.map((n) => (n.id === s.leaf ? { ...n, ...patch } : n)) }
}

/** Selecting a user entry restores its text without dropping the old branch. */
export function navigate(s: Session, turn: Turn, user: boolean): Session {
  return { ...s, leaf: user ? turn.parent : turn.id, draft: user ? turn.prompt : '' }
}
export function derive(s: Session, fork?: Turn): Session {
  const source = fork ? navigate(s, fork, true) : s
  return {
    ...source,
    mode: source.mode === 'read' ? 'read' : 'default',
    blocks: 0,
    id: uid(),
    title: s.title + (fork ? ' · 派生' : ' · 副本'),
    nodes: history(source),
    when: '现在',
    draft: fork?.prompt ?? '',
    running: false,
    queue: [],
  }
}

export function submit(s: Session, text: string): Session {
  if (!text.trim() || waiting(s)) return s
  if (s.running) {
    return { ...s, draft: '', queue: s.steer ? [text, ...s.queue] : [...s.queue, text] }
  }
  const node: Turn = { id: uid(), model: s.model, parent: s.leaf, prompt: text.trim(), reply: '' }
  let blocks = s.blocks
  const proposal = demoProposal(text)
  if (/问我|询问我|\/ask/.test(text)) {
    node.question = '希望测试覆盖哪些场景？'
  } else if (
    proposal &&
    (proposal.tool !== 'tests' || s.mode === 'read' || !projects[s.project].trusted)
  ) {
    const decision = reviewProposal(s.mode, projects[s.project].trusted, proposal, s.blocks)
    Object.assign(node, decision, { tool: proposal.tool, mode: s.mode })
    if (s.mode === 'auto' && decision.approval === 'blocked') blocks = Math.min(3, blocks + 1)
    if (decision.approval === 'automatic' || decision.approval === 'timeout') blocks = 0
  } else if (proposal?.tool === 'tests') {
    node.testTicks = 0
  }
  return {
    ...s,
    nodes: [...s.nodes, node],
    blocks,
    leaf: node.id,
    draft: '',
    when: '现在',
    running: !node.question && !node.approval,
    title: s.title === '新会话' ? text.trim().slice(0, 24) : s.title,
  }
}
export function respond(s: Session, decision: string): Session {
  const n = current(s)
  if (!n || !waiting(s)) return s
  if (n.question)
    return advance(
      changeLeaf(s, {
        question: undefined,
        reply: '你选择了「' + decision + '」。已将这个范围加入测试计划。',
      }),
    )
  if (!n.tool) return s
  const yes = decision === '允许一次' && s.mode !== 'read'
  return advance(
    changeLeaf(
      { ...s, blocks: yes ? 0 : s.blocks },
      {
        approval: yes ? 'allowed' : 'denied',
        reason: yes ? '你已允许本次操作。' : '本次操作未执行。',
        reply: yes ? tools[n.tool].success : '已拒绝执行，项目保持不变。',
      },
    ),
  )
}

/** A completed simulated decision must not strand the next queued message. */
function advance(session: Session): Session {
  let next = session
  while (!next.running && !waiting(next) && next.queue.length) {
    const [pending, ...queue] = next.queue
    next = { ...submit({ ...next, queue }, pending), draft: next.draft }
  }
  return next
}
export function stop(s: Session): Session {
  return {
    ...changeLeaf(s, { stop: true }),
    running: false,
    draft: [...s.queue, s.draft].filter(Boolean).join('\n'),
    queue: [],
  }
}
export function tick(s: Session): Session {
  const n = current(s)
  if (!s.running || !n) return s
  // Show a live tool before streaming the simulated answer.
  if (n.testTicks !== undefined && n.testTicks < testRunTicks)
    return changeLeaf(s, { testTicks: n.testTicks + 1 })
  const result =
    n.prompt.includes('行评') || n.prompt.includes('审查意见')
      ? '收到这条行级反馈。我会先核对相关代码，再确认过期边界和现有调用是否一致。'
      : /测试|test/i.test(n.prompt)
        ? '模拟测试运行结束，12 项测试全部通过。缓存测试覆盖了正常读取、到期前读取与到期边界。'
        : /缓存|ttl/i.test(n.prompt)
          ? '当前默认有效期为 5 分钟。缓存读取时检查 expiresAt，过期的条目会被移除。若需要定期回收，可以单独加入清理任务。'
          : '这是一条本地模拟回复。可以继续尝试「运行测试」「升级依赖」或「问我测试范围」，体验工具调用和问答流程。'
  const next = changeLeaf(s, { reply: result.slice(0, n.reply.length + 2) })
  if (n.reply.length + 2 < result.length) return next
  next.running = false
  return advance(next)
}

export type Row = { old?: number; line?: number; kind: 'del' | 'add' | 'same'; text: string }
/** Longest common subsequence for small fixture files. */
export function diff(left: string, right: string): Row[] {
  const a = left.split('\n'),
    b = right.split('\n')
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] =
        a[i] === b[j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  const rows: Row[] = []
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j])
      rows.push({ kind: 'same', text: a[i], old: ++i, line: ++j })
    else if (j === b.length || (i < a.length && lengths[i + 1][j] >= lengths[i][j + 1]))
      rows.push({ kind: 'del', text: a[i], old: ++i })
    else rows.push({ kind: 'add', text: b[j], line: ++j })
  }
  return rows
}
export function changes(base: Files, result: Files) {
  return Object.keys(base)
    .filter((path) => base[path] !== result[path])
    .map((path) => {
      const rows = diff(base[path], result[path])
      return {
        path,
        rows,
        added: rows.filter((r) => r.kind === 'add').length,
        removed: rows.filter((r) => r.kind === 'del').length,
      }
    })
}

/** Match old and new rows inside each hunk. Blank slots keep unchanged lines aligned. */
export function alignRows(rows: Row[]) {
  const output: Array<[Row | null, Row | null]> = []
  let left: Row[] = [],
    right: Row[] = []
  function flush() {
    for (let i = 0; i < Math.max(left.length, right.length); i++)
      output.push([left[i] ?? null, right[i] ?? null])
    left = []
    right = []
  }
  for (const row of rows) {
    if (row.kind === 'del') left.push(row)
    else if (row.kind === 'add') right.push(row)
    else {
      flush()
      output.push([row, row])
    }
  }
  flush()
  return output
}
