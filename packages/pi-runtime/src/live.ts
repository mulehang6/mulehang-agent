import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  createAgentSessionRuntime,
  createAgentSessionServices,
  createAgentSessionFromServices,
  SessionManager,
  getAgentDir,
  ProjectTrustStore,
  SettingsManager,
  createMcpExtension,
  createToolSearchExtension,
  createCodemodeExtension,
  parseSessionEntries,
  CURRENT_SESSION_VERSION,
  type AgentSession,
  type AgentSessionEvent,
  type AgentSessionRuntime,
} from '@earendil-works/pi-coding-agent'
import type { Live, Mode, Action, ViewLine, Prompt } from '@mulehang/contracts'
import { branch } from '@mulehang/workspace'
import { tree, project, candidate, stamp, sessionDirectory, type Candidate } from './index.ts'
import { tools, Dialogs, redact } from './guard.ts'

export type Boot = { cwd: string; mode: Mode; directory?: string; item?: Candidate; expected?: string }
export type Publish = (live: Live, item: Candidate, stamp: string) => void
const builtins = [
  { name: 'mcp', factory: createMcpExtension() },
  { name: 'codemode', factory: createCodemodeExtension() },
  { name: 'tool-search', factory: createToolSearchExtension() },
].map((x) => ({ ...x, builtin: true, replaceable: true }))
/** One owner per file. A new runtime epoch invalidates previous approvals and events. */
export async function start(input: Boot, publish: Publish) {
  const { cwd, mode, item } = input
  const agentDir = getAgentDir()
  const dir = await sessionDirectory(input.directory)
  const full = mode === 'full'
  const trusted = new ProjectTrustStore(agentDir).get(cwd)
  if (trusted === false && full) throw Error('Pi 已禁止信任该项目，请先在 Pi 中核对。')
  if (item) {
    if (realpathSync(item.path) !== item.path || stamp(item.path) !== input.expected)
      throw Error('EXTERNAL_CHANGE')
    const head = parseSessionEntries(readFileSync(item.path, 'utf8'))[0]
    if (
      head?.type !== 'session' ||
      head.id !== item.id ||
      head.version !== CURRENT_SESSION_VERSION ||
      !head.cwd ||
      resolve(head.cwd) !== cwd
    )
      throw Error('请先用 Pi CLI 确认会话版本及工作目录')
  }
  const manager = item ? SessionManager.open(item.path, dir) : SessionManager.create(cwd, dir)
  let baseline = stamp(manager.getSessionFile()!)
  let baselineFile = manager.getSessionFile()!
  let conflict = false
  const queued = new Map<string, string[]>()
  let runtime: AgentSessionRuntime
  let title = item?.row.title ?? '新会话'
  let run = '',
    request = '',
    disposed = false,
    mutating = false,
    stop = false
  let listener: (() => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const seen = new Set<string>()
  const state: Live = {
    epoch: randomUUID(),
    seq: 0,
    mode,
    running: false,
    stage: '连接 Pi',
    error: '',
    lines: [],
    pending: [],
    queue: [],
    tree: [],
    leaf: null,
    model: '',
    models: [],
    level: '',
    levels: [],
    resources: [],
    commands: [],
    changes: [],
    branch: await branch(cwd),
  }
  const session = () => runtime.session
  const current = () => candidate(runtime?.session.sessionManager ?? manager, title)
  const emit = () => {
    clearTimeout(timer)
    timer = undefined
    if (disposed) return
    state.seq++
    publish(state, current(), baseline)
  }
  const soon = () => {
    timer ??= setTimeout(emit, 45)
  }
  const dialogs = new Dialogs(state, emit)
  function externalChange() {
    if (conflict || disposed) return
    conflict = true
    state.error = 'Pi 会话已被外部更改，请断开后刷新。已发生的操作请核对工作区。'
    if (state.running) {
      stop = true
      dialogs.cancel()
      session().clearQueue()
      void session()
        .abort()
        .catch(() => {})
    }
    emit()
  }
  const check = () => {
    if (disposed || stop) throw Error('已取消')
    if (conflict || stamp(current().path) !== baseline) {
      externalChange()
      throw Error('EXTERNAL_CHANGE')
    }
  }
  /** Pi persists after its public message_end event. Only accept appends matching Pi's own entries. */
  const record = () => {
    if (conflict || disposed) return
    const path = current().path
    const next = stamp(path)
    if (next === baseline && path === baselineFile) return
    if (path === baselineFile) {
      if (next === 'new') {
        externalChange()
        return
      }
      try {
        const raw = readFileSync(path, 'utf8')
        const disk = parseSessionEntries(raw)
        const inMemory = session().sessionManager.getEntries()
        const header = disk.shift()
        if (
          header?.type !== 'session' ||
          header.id !== current().id ||
          disk.length !== inMemory.length ||
          disk.some(
            (entry, i) =>
              entry.id !== inMemory[i]?.id || JSON.stringify(entry) !== JSON.stringify(inMemory[i]),
          )
        ) {
          externalChange()
          return
        }
      } catch {
        externalChange()
        return
      }
    }
    baselineFile = path
    baseline = next
  }
  const guarded = tools({
    cwd,
    state,
    dialogs,
    session,
    run: () => run,
    request: () => request,
    check,
    emit,
  })
  const calls = new Map<string, ViewLine>()
  let streaming: ViewLine | undefined
  const meta = () => {
    const s = session()
    state.leaf = s.sessionManager.getLeafId()
    state.tree = tree(s.sessionManager)
    state.model = s.model ? s.model.provider + '/' + s.model.id : ''
    state.models = s.modelRuntime.getAvailableSnapshot().map((m) => m.provider + '/' + m.id)
    state.level = s.thinkingLevel
    state.levels = s.getAvailableThinkingLevels()
    state.usage = s.getContextUsage()?.percent ?? undefined
    state.resources = [
      ...state.resources.filter((r) => !r.startsWith('工具 · ')),
      ...s.getActiveToolNames().map((n) => '工具 · ' + n),
    ]
    state.title = s.sessionName || title
    title = state.title
  }
  /** Fold incremental messages into a replaceable snapshot, never replay commands on reconnect. */
  function onEvent(e: AgentSessionEvent) {
    if (e.type === 'message_start' && e.message.role === 'user') {
      const body = e.message.content
      const text =
        typeof body === 'string'
          ? body
          : body.map((p) => (p.type === 'text' ? p.text : '[图片]')).join('\n')
      const queuedId = queued.get(text)?.shift()
      if (queuedId) {
        run = queuedId
        request = text
      }
      state.lines.push({ role: 'user', text, run })
      if (title === '新会话') title = text.slice(0, 70)
    }
    if ((e.type === 'message_update' || e.type === 'message_end') && e.message.role === 'assistant') {
      const text = e.message.content
        .filter((p) => p.type === 'text')
        .map((p) => p.text)
        .join('')
      if (text) {
        if (!streaming) {
          streaming = { role: 'assistant', text, run }
          state.lines.push(streaming)
        }
        streaming.text = text
        state.stage = '生成中'
      }
      if (e.type === 'message_end') {
        if (e.message.stopReason === 'error') state.error = redact(e.message.errorMessage ?? '请求失败')
        streaming = undefined
      }
    }
    if (e.type === 'message_end' || e.type === 'compaction_end') queueMicrotask(record)
    if (e.type === 'tool_execution_start') {
      const line: ViewLine = {
        role: 'tool',
        text: redact(String(e.args?.command ?? e.args?.path ?? e.args?.pattern ?? '')),
        name: e.toolName,
        run,
        status: '准备中',
      }
      if (typeof e.args?.path === 'string') line.path = e.args.path
      calls.set(e.toolCallId, line)
      state.lines.push(line)
      state.stage = e.toolName
    }
    if (e.type === 'tool_execution_update' || e.type === 'tool_execution_end') {
      const line = calls.get(e.toolCallId)
      const result = e.type === 'tool_execution_end' ? e.result : e.partialResult
      if (line) {
        line.detail = redact(
          (result?.content ?? [])
            .filter((p: { type: string }) => p.type === 'text')
            .map((p: { text: string }) => p.text)
            .join('\n'),
        )
        line.status = e.type === 'tool_execution_end' ? (e.isError ? '失败' : '完成') : '执行中'
        if (e.type === 'tool_execution_end') {
          line.duration = e.durationMs
          calls.delete(e.toolCallId)
        }
      }
    }
    if (e.type === 'queue_update') state.queue = [...e.steering, ...e.followUp]
    if (e.type === 'compaction_start') state.stage = '压缩上下文'
    if (e.type === 'auto_retry_start') state.stage = '重试中'
    if (e.type === 'agent_end') state.stage = '等待 Pi 结算'
    if (e.type === 'agent_settled') state.stage = e.aborted ? '已取消' : '已完成'
    soon()
  }
  /** Restricted sessions use a closed list of wrapped definitions. Only full mode loads arbitrary code. */
  runtime = await createAgentSessionRuntime(
    async (opts) => {
      const services = await createAgentSessionServices({
        cwd,
        agentDir,
        settingsManager: SettingsManager.create(cwd, agentDir, {
          projectTrusted: full && trusted !== false,
        }),
        resourceLoaderOptions: {
          noExtensions: !full,
          noThemes: true,
          extensionFactories: full ? builtins : [],
          noContextFiles: trusted === false,
        },
        resourceLoaderReloadOptions: { resolveProjectTrust: async () => full && trusted !== false },
      })
      if (opts.sessionManager === manager && stamp(manager.getSessionFile()!) !== baseline)
        throw Error('EXTERNAL_CHANGE')
      const created = await createAgentSessionFromServices({
        services,
        sessionManager: opts.sessionManager,
        sessionStartEvent: opts.sessionStartEvent,
        ...(full ? {} : { tools: guarded.map((t) => t.name), customTools: guarded }),
      })
      return { ...created, services, diagnostics: services.diagnostics }
    },
    { cwd, agentDir, sessionManager: manager },
  )
  const bind = async (s: AgentSession) => {
    state.lines = project(s.sessionManager).lines
    listener = s.subscribe(onEvent)
    await s.bindExtensions({
      uiContext: dialogs.ui(),
      mode: 'rpc',
      onError: () => {
        state.error = '扩展加载或执行失败'
        emit()
      },
    })
    const resources = s.resourceLoader
    state.commands = [
      ...s.extensionRunner.getRegisteredCommands().map((c) => '/' + c.name),
      ...s.promptTemplates.map((p) => '/' + p.name),
      ...resources.getSkills().skills.map((k) => '/skill:' + k.name),
    ]
    state.resources = [
      'Pi 目录 · ' + agentDir,
      '会话目录 · ' + s.sessionManager.getSessionDir(),
      'Pi 项目信任 · ' + (trusted === null ? '未记录' : trusted ? '已信任' : '已拒绝'),
      full ? '已授权扩展代码' : '第三方扩展和 MCP 未加载',
      ...resources.getSkills().skills.map((k) => 'Skill · ' + k.name),
      ...resources.getExtensions().extensions.map((e) => '扩展 · ' + e.path),
      ...runtime.diagnostics.map((d) => '诊断 · ' + redact(d.message)),
    ]
    state.stage = '就绪'
    meta()
    record()
  }
  runtime.setBeforeSessionInvalidate(() => {
    listener?.()
    dialogs.cancel()
  })
  runtime.setRebindSession(bind)
  await bind(session())
  emit()

  /** No await between occupancy check and accepting the run. */
  async function submit(action: Prompt) {
    if (seen.has(action.requestId)) return
    check()
    const s = session()
    if (!s.model) throw Error('请先在 Pi CLI 配置模型和凭据')
    if (!action.text.trim() && !action.images.length) throw Error('消息为空')
    if (action.images.length && !s.model.input.includes('image')) throw Error('当前模型不支持图片')
    const images = action.images.map((img) => ({ ...img, type: 'image' as const }))
    if (state.running && action.behavior === 'prompt') throw Error('BUSY')
    if (!state.running && action.behavior !== 'prompt') throw Error('运行已结束，请重新发送')
    seen.add(action.requestId)
    if (seen.size > 512) seen.delete(seen.values().next().value!)
    if (state.running) {
      const ids = queued.get(action.text) ?? []
      ids.push(action.requestId)
      queued.set(action.text, ids)
      try {
        if (action.behavior === 'steer') await s.steer(action.text, images)
        else await s.followUp(action.text, images)
      } catch (error) {
        seen.delete(action.requestId)
        queued.set(
          action.text,
          ids.filter((id) => id !== action.requestId),
        )
        throw error
      }
      state.accepted = action.requestId
      emit()
      return
    }
    state.accepted = undefined
    state.running = true
    run = action.requestId
    request = action.text
    state.stage = '等待模型'
    state.error = ''
    emit()
    const start = Date.now()
    // File notifications may be coalesced. Verify the entire revision even on a silent provider.
    const monitor = setInterval(() => {
      if (!state.running || disposed || conflict || stop) return
      try {
        if (stamp(current().path) !== baseline) record()
      } catch {
        externalChange()
      }
    }, 1000)
    void (async () => {
      try {
        await s.prompt(action.text, {
          images,
          preflightResult: () => {
            state.accepted = run
            emit()
          },
        })
        await s.waitForIdle()
      } catch (e) {
        state.error = redact(e instanceof Error ? e.message : '发送失败')
      } finally {
        clearInterval(monitor)
        state.running = false
        state.stage = stop ? '已取消' : state.error ? '请求失败' : '已完成'
        for (const line of calls.values()) line.status = '已停止'
        const first = state.lines.find((l) => l.run === run && l.role === 'user')
        if (first) first.duration = Date.now() - start
        calls.clear()
        queued.clear()
        streaming = undefined
        stop = false
        meta()
        record()
        emit()
      }
    })()
  }
  return {
    state,
    current,
    verify() {
      if (!disposed && !mutating && !state.running) check()
    },
    async act(a: Action) {
      if (a.kind === 'answer') {
        if (conflict) throw Error('EXTERNAL_CHANGE')
        dialogs.answer(a.id, a.answer)
        return
      }
      if (a.kind === 'stop') {
        stop = state.running
        dialogs.cancel()
        session().clearQueue()
        await session().abort()
        return
      }
      if (a.kind === 'attach') {
        check()
        if (state.running || mutating) throw Error('BUSY')
        return
      }
      if (mutating) throw Error('BUSY')
      if (a.kind === 'submit') return submit(a)
      if (state.running) throw Error('BUSY')
      check()
      mutating = true
      try {
        const s = session()
        if (a.kind === 'model') {
          const model = s.modelRuntime
            .getAvailableSnapshot()
            .find((m) => m.provider + '/' + m.id === a.model)
          if (!model) throw Error('模型不可用')
          if (state.model !== a.model) await s.setModel(model)
          const level = s.getAvailableThinkingLevels().find((l) => l === a.thinking)
          if (level) s.setThinkingLevel(level)
        } else if (a.kind === 'tree') {
          if (a.method === 'rename') {
            s.setSessionName(a.value)
            title = a.value
          } else if (a.method === 'navigate') {
            const result = await s.navigateTree(a.value, { summarize: false })
            if (!result.cancelled) {
              state.draft = result.editorText
              state.lines = project(s.sessionManager).lines
            }
          } else {
            if (full || mode === 'auto') throw Error('派生前请切换至默认或只读模式')
            const result = await runtime.fork(a.value, {
              position: a.method === 'fork' ? 'before' : 'at',
            })
            if (!result.cancelled) {
              state.draft = result.selectedText
              state.changes = []
              title = '分支 · ' + title
            }
          }
        } else throw Error('INVALID_REQUEST')
        meta()
        record()
        emit()
        state.draft = undefined
      } finally {
        mutating = false
      }
    },
    async close() {
      disposed = true
      clearTimeout(timer)
      dialogs.cancel()
      listener?.()
      if (state.running) {
        stop = true
        session().clearQueue()
        await session().abort()
      }
      await runtime.dispose()
    },
  }
}
