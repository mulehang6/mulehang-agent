import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { readFile, lstat, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  getAgentDir,
  ProjectTrustStore,
  SessionManager,
  SettingsManager,
  parseSessionEntries,
  CURRENT_SESSION_VERSION,
} from '@earendil-works/pi-coding-agent'
import type { SessionRow, Snapshot, Line, NodeInfo } from '@mulehang/contracts'

/** Main keeps these references private and drops them whenever the directory changes. */
export type Candidate = { row: SessionRow; path: string; id: string }

/** Read only global settings. An arbitrary launch cwd must not authorize project resources. */
export async function sessionDirectory(selected?: string) {
  if (selected) return resolve(selected)
  let sessionDir = process.env.PI_CODING_AGENT_SESSION_DIR
  if (!sessionDir) {
    try {
      const json = await readFile(join(getAgentDir(), 'settings.json'), 'utf8')
      sessionDir = JSON.parse(json.replace(/^\uFEFF/, '')).sessionDir
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  return sessionDir ? SettingsManager.inMemory({ sessionDir }).getSessionDir() : undefined
}

/** Pi owns discovery and ordering. Never forward its full-text search index to the page. */
export async function listSessions(selected?: string): Promise<Candidate[]> {
  const dir = await sessionDirectory(selected)
  if (dir && !(await lstat(dir)).isDirectory()) throw new Error('INVALID_DIRECTORY')
  const items = await SessionManager.listAll(dir)
  const results: Candidate[] = []
  for (const item of items) {
    if (typeof item.id !== 'string' || !item.id || typeof item.path !== 'string') continue
    const path = await realpath(item.path).catch(() => null)
    if (!path || path !== resolve(item.path)) continue
    const handle = createHash('sha256')
      .update(JSON.stringify([path, item.id]))
      .digest('hex')
    const title = item.name || (item.firstMessage === '(no messages)' ? '未命名会话' : item.firstMessage)
    results.push({
      path,
      id: item.id,
      row: {
        handle,
        title: title.replace(/\s+/g, ' ').slice(0, 160),
        cwd: item.cwd,
        updated: item.modified.getTime() || 0,
      },
    })
  }
  return results
}

/** A persisted SessionManager.open may migrate the file. Use Pi's in-memory tree instead. */
export async function readSession(path: string, id: string, detailed = false): Promise<Snapshot> {
  if ((await realpath(path)) !== path || !(await lstat(path)).isFile()) throw new Error('STALE_SESSION')
  const entries = parseSessionEntries(await readFile(path, 'utf8'))
  const header = entries[0]
  if (header?.type !== 'session' || header.id !== id || (header.version ?? 1) > CURRENT_SESSION_VERSION)
    throw new Error('STALE_SESSION')
  const manager = SessionManager.inMemory(header.cwd || process.cwd(), undefined, entries)
  // getBranch follows parent pointers without cycle detection in Pi 1.12.
  const seen = new Set<string>()
  for (const entry of manager.getEntries()) {
    if (
      typeof entry.id !== 'string' ||
      !entry.id ||
      seen.has(entry.id) ||
      (entry.parentId !== null && !seen.has(entry.parentId))
    )
      throw new Error('INVALID_TREE')
    seen.add(entry.id)
  }
  return { ...project(manager), ...(detailed ? { tree: tree(manager) } : {}) }
}

/** Render only the selected branch. */
export function project(manager: SessionManager): Snapshot {
  const lines: Line[] = []
  for (const entry of manager.getBranch()) {
    if (entry.type !== 'message') continue
    const msg = entry.message
    if (msg.role === 'toolResult') {
      lines.push({ role: 'tool', text: (msg.isError ? '失败 · ' : '') + msg.toolName })
    } else if (msg.role === 'user' || msg.role === 'assistant') {
      const text =
        typeof msg.content === 'string'
          ? msg.content
          : msg.content
              .map((part) => (part.type === 'text' ? part.text : part.type === 'image' ? '[图片]' : ''))
              .filter(Boolean)
              .join('\n')
      if (typeof text === 'string' && text.trim()) lines.push({ role: msg.role, text })
    }
  }
  return { leaf: manager.getLeafId(), lines }
}

/** Preserve parent links including non-message nodes, which may themselves be the active leaf. */
export function tree(manager: SessionManager): NodeInfo[] {
  return manager.getEntries().map((entry) => {
    const m = entry.type === 'message' ? entry.message : null
    const user = m?.role === 'user'
    const title =
      m?.role === 'assistant' || m?.role === 'user'
        ? typeof m.content === 'string'
          ? m.content
          : m.content.map((p) => (p.type === 'text' ? p.text : '')).join(' ')
        : m?.role
    return { id: entry.id, parent: entry.parentId, title: (title || entry.type).slice(0, 100), user }
  })
}

/** Full file fingerprint catches external appends, replacements and same-size edits. */
export function stamp(path: string) {
  const stat = statSync(path, { throwIfNoEntry: false })
  if (!stat) return 'new'
  return [
    stat.dev,
    stat.ino,
    stat.size,
    stat.mtimeMs,
    createHash('sha256').update(readFileSync(path)).digest('hex'),
  ].join(':')
}
export function candidate(manager: SessionManager, title: string): Candidate {
  const path = manager.getSessionFile()!,
    id = manager.getSessionId()
  return {
    path,
    id,
    row: {
      cwd: manager.getCwd(),
      title,
      updated: Date.now(),
      handle: createHash('sha256')
        .update(JSON.stringify([path, id]))
        .digest('hex'),
    },
  }
}

/** The host consumes only a trust decision, never the contents of Pi's trust file. */
export function projectTrust(cwd: string) {
  try {
    return new ProjectTrustStore(getAgentDir()).get(cwd)
  } catch {
    // An unreadable trust store must not prevent browsing history or grant access.
    return null
  }
}
