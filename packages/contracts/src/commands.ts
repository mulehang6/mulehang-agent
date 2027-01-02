import { z } from 'zod'
const handle = z.string().regex(/^[0-9a-f]{64}$/)
const short = z.string().min(1).max(2048)
const text = z.string().max(128000)
const mode = z.enum(['readonly', 'default', 'auto', 'full'])
const image = z.strictObject({
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  data: z
    .string()
    .max(4000000)
    .regex(/^[A-Za-z0-9+/]+=*$/),
})
/** Only the host may turn a session handle into a filesystem path. */
export const actions = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('create') }),
  z.strictObject({ kind: z.literal('attach'), handle, mode }),
  z.strictObject({ kind: z.literal('release'), handle }),
  z.strictObject({ kind: z.literal('prepare'), handle }),
  z.strictObject({ kind: z.literal('draft'), handle, text }),
  z.strictObject({
    kind: z.literal('submit'),
    handle,
    requestId: z.uuid(),
    text,
    images: z.array(image).max(3),
    behavior: z.enum(['prompt', 'steer', 'followUp']),
  }),
  z.strictObject({ kind: z.literal('stop'), handle }),
  z.strictObject({ kind: z.literal('answer'), handle, id: z.uuid(), answer: text.nullable() }),
  z.strictObject({ kind: z.literal('model'), handle, model: short, thinking: short.optional() }),
  z.strictObject({
    kind: z.literal('tree'),
    handle,
    method: z.enum(['navigate', 'fork', 'clone', 'rename']),
    value: short,
  }),
  z.strictObject({
    kind: z.literal('prefs'),
    group: z.boolean(),
    light: z.boolean(),
    compact: z.boolean(),
    width: z.number().int().min(240).max(560),
  }),
  z.strictObject({
    kind: z.literal('place'),
    handles: z.array(handle).max(500),
    shelf: z.enum(['settled', 'working', 'pinned']),
  }),
  z.strictObject({ kind: z.literal('files'), handle, path: z.string().max(2048) }),
  z.strictObject({ kind: z.literal('read'), handle, path: short }),
  z.strictObject({ kind: z.literal('projectEditor'), handle }),
  z.strictObject({ kind: z.literal('external'), handle, path: short }),
  z.strictObject({
    kind: z.literal('save'),
    handle,
    path: short,
    version: z.union([handle, z.literal('missing')]),
    text: z.string().max(1000000),
  }),
  z.strictObject({ kind: z.literal('changes'), handle }),
  z.strictObject({
    kind: z.literal('terminal'),
    handle,
    tab: z.uuid(),
    action: z.enum(['open', 'write', 'resize', 'close']),
    text: text.optional(),
    cols: z.number().int().min(2).max(1000).optional(),
    rows: z.number().int().min(2).max(500).optional(),
  }),
])
export type Action = z.infer<typeof actions>
export type Mode = z.infer<typeof mode>
export type Prompt = Extract<Action, { kind: 'submit' }>
export type Choice = { id: string; title: string; message: string; options?: string[]; input?: boolean }
export type Change = { path: string; before: string; after: string; run?: string; unavailable?: boolean }
export type FileView = { path: string; text: string; version: string }
export type Entry = { path: string; directory: boolean }
export type NodeInfo = { id: string; parent: string | null; title: string; user: boolean }
export type ViewLine = {
  role: 'user' | 'assistant' | 'tool'
  text: string
  name?: string
  detail?: string
  status?: string
  path?: string
  run?: string
  duration?: number
}
export type Live = {
  epoch: string
  seq: number
  mode: Mode
  running: boolean
  stage: string
  error: string
  lines: ViewLine[]
  pending: Choice[]
  queue: string[]
  tree: NodeInfo[]
  leaf: string | null
  model: string
  models: string[]
  level: string
  levels: string[]
  usage?: number
  resources: string[]
  commands: string[]
  changes: Change[]
  branch?: string
  title?: string
  draft?: string
  accepted?: string
}
export type TerminalView = { tab: string; text: string; closed: boolean }
export type Prefs = {
  group: boolean
  light: boolean
  compact: boolean
  width: number
  places: Record<string, string>
}
export type State = {
  live: Record<string, Live>
  drafts: Record<string, string>
  terms: Record<string, TerminalView[]>
  prefs: Prefs
}
export type Reply = {
  handle?: string
  error?: string
  file?: FileView
  entries?: Entry[]
  changes?: Change[]
}
export type Event =
  | { type: 'live'; handle: string; live: Live }
  | { type: 'terminal'; handle: string; term: TerminalView }
  | { type: 'sleep'; handle: string }
  | { type: 'preferences'; prefs: Prefs }
  | { type: 'alert'; handle: string; error: string }
export const events = 'mulehang:events:v1'
export const control = 'mulehang:control:v1'
export const restore = 'mulehang:restore:v1'

export const settingsChannel = 'mulehang:settings:v1'
export const appearance = z.strictObject({
  group: z.boolean(),
  light: z.boolean(),
  compact: z.boolean(),
})
export const settingsRequest = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('show'),
    handle: handle.optional(),
    resources: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal('read') }),
  z.strictObject({ kind: z.literal('update'), value: appearance }),
])
export type Appearance = z.infer<typeof appearance>
export type SettingsInfo = {
  showResources: boolean
  appearance: Appearance
  title?: string
  resources: string[]
  models: string[]
  model?: string
}
export type SettingsApi = {
  read: () => Promise<SettingsInfo>
  update: (value: Appearance) => Promise<SettingsInfo>
}
