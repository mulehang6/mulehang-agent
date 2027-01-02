import type { Action, Reply, State, Event, ViewLine, NodeInfo } from './commands.ts'
export * from './commands.ts'
/** Renderer-facing data excludes paths to JSONL files, tool arguments, images and credentials. */
export type SessionRow = { handle: string; title: string; cwd: string; updated: number }
export type Line = ViewLine
export type Snapshot = { leaf: string | null; lines: Line[]; tree?: NodeInfo[]; stamp?: string }
export type Catalog = { rows: SessionRow[]; custom: boolean }
export type Source = 'current' | 'choose' | 'default'
export type Desktop = {
  settings(handle?: string, resources?: boolean): Promise<void>
  act(action: Action): Promise<Reply>
  restore(): Promise<State>
  watch(cb: (event: Event) => void): () => void
  list(source: Source): Promise<Catalog | null>
  open(handle: string): Promise<Snapshot>
}
export const channel = 'mulehang:sessions:v1'
export type Request = { v: 1; op: 'list'; source: Source } | { v: 1; op: 'open'; handle: string }

/** Reject extra fields, paths and unversioned requests before routing. */
export function isRequest(value: unknown): value is Request {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return false
  const request = value as Record<string, unknown>
  return (
    request.v === 1 &&
    ((request.op === 'list' &&
      typeof request.source === 'string' &&
      ['current', 'choose', 'default'].includes(request.source)) ||
      (request.op === 'open' &&
        typeof request.handle === 'string' &&
        /^[a-f0-9]{64}$/.test(request.handle)))
  )
}
