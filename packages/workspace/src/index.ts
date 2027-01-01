import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import {
  lstatSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  mkdirSync,
  readdirSync,
} from 'node:fs'
import { resolve, relative, dirname, join, isAbsolute, sep } from 'node:path'
import type { Change, Entry, FileView } from '@mulehang/contracts'

/** Refuse traversal, links, Windows device paths and alternate streams at each boundary. */
export function local(cwd: string, path: string) {
  const root = realpathSync(cwd)
  const file = resolve(root, path || '.')
  const rel = relative(root, file)
  if (isAbsolute(rel) || rel.split(sep).includes('..') || rel.includes(':') || path.includes('\0'))
    throw Error('OUTSIDE')
  let cursor = root
  for (const segment of rel.split(sep)) {
    if (!segment) continue
    if (
      process.platform === 'win32' &&
      (/^[. ]|[. ]$/.test(segment.slice(-1)) ||
        /^(con|nul|prn|aux|com[1-9]|lpt[1-9])(\.|$)/i.test(segment))
    )
      throw Error('OUTSIDE')
    cursor = join(cursor, segment)
    const stat = lstatSync(cursor, { throwIfNoEntry: false })
    if (stat && (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink > 1))))
      throw Error('OUTSIDE')
  }
  return { file, path: rel.split(sep).join('/') }
}
/** Snapshot the exact UTF-8 bytes before accepting an editor save. */
export function read(cwd: string, path: string): FileView {
  const entry = local(cwd, path)
  const stat = lstatSync(entry.file, { throwIfNoEntry: false })
  if (!stat) return { path: entry.path, text: '', version: 'missing' }
  if (!stat.isFile() || stat.size > 1000000) throw Error('UNSUPPORTED')
  const bytes = readFileSync(entry.file)
  if (bytes.includes(0) || !Buffer.from(bytes.toString()).equals(bytes)) throw Error('UNSUPPORTED')
  return {
    path: entry.path,
    text: bytes.toString(),
    version: createHash('sha256').update(bytes).digest('hex'),
  }
}
/** Synchronous final check and same-directory replacement keep writes scoped to a version. */
export function save(cwd: string, path: string, version: string, text: string) {
  const target = local(cwd, path)
  if (Buffer.byteLength(text) > 1000000 || text.includes('\0')) throw Error('UNSUPPORTED')
  if (read(cwd, path).version !== version) throw Error('CONFLICT')
  mkdirSync(dirname(target.file), { recursive: true })
  const tmp = target.file + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, text, {
    flag: 'wx',
    mode: lstatSync(target.file, { throwIfNoEntry: false })?.mode ?? 0o600,
  })
  try {
    if (read(cwd, path).version !== version) throw Error('CONFLICT')
    renameSync(tmp, target.file)
  } catch (error) {
    unlinkSync(tmp)
    throw error
  }
  return read(cwd, path)
}
/** Project tree excludes VCS internals and dependency stores. */
export function files(cwd: string, path: string): Entry[] {
  const dir = local(cwd, path)
  return readdirSync(dir.file, { withFileTypes: true })
    .filter((x) => (x.isDirectory() || x.isFile()) && !['.git', 'node_modules'].includes(x.name))
    .map((x) => ({ path: [dir.path, x.name].filter(Boolean).join('/'), directory: x.isDirectory() }))
    .sort((a, b) => Number(b.directory) - Number(a.directory) || a.path.localeCompare(b.path))
}
/** Git runs without optional locks or external diff helpers. */
async function git(cwd: string, ...args: string[]) {
  const result = await promisify(execFile)(
    'git',
    [
      '--no-optional-locks',
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.hooksPath=/dev/null',
      '-C',
      cwd,
      ...args,
    ],
    { maxBuffer: 2000000, timeout: 10000, windowsHide: true, encoding: 'utf8' },
  )
  return result.stdout
}
export async function branch(cwd: string) {
  return (await git(cwd, 'branch', '--show-current').catch(() => '')).trim()
}
/** Compare working files against HEAD, including preexisting, staged and untracked changes. */
export async function changes(cwd: string): Promise<Change[]> {
  const prefix = (await git(cwd, 'rev-parse', '--show-prefix')).trim()
  const status = await git(
    cwd,
    'status',
    '--porcelain=v1',
    '--no-renames',
    '-z',
    '--untracked-files=all',
    '--',
    '.',
  )
  const list: Change[] = []
  for (const row of status.split('\0')) {
    if (!row || !row.slice(3).startsWith(prefix)) continue
    if (list.length >= 200) throw Error('TOO_MANY')
    const path = row.slice(3 + prefix.length)
    try {
      const before =
        row.startsWith('??') || row.startsWith('A')
          ? ''
          : await git(cwd, 'show', 'HEAD:' + prefix + path)
      const after = read(cwd, path).text
      if (before.includes('\0') || before.length + after.length > 350000) throw Error('UNSUPPORTED')
      list.push({ path, before, after })
    } catch {
      list.push({ path, before: '', after: '', unavailable: true })
    }
  }
  return list
}
