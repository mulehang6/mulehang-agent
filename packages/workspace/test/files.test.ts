import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
  linkSync,
  rmSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { local, read, save, files, changes } from '../src/index.ts'

test('scoped UTF-8 editing refuses links, binary, stale versions and traversal', (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'scope-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const root = join(tmp, '项目')
  mkdirSync(root)
  const doc = save(root, 'lib/你好.ts', 'missing', 'line 1\r\n')
  assert.equal(read(root, doc.path).text, 'line 1\r\n')
  assert.deepEqual(files(root, ''), [{ path: 'lib', directory: true }])
  assert.throws(() => save(root, doc.path, 'missing', 'conflict'), /CONFLICT/)
  writeFileSync(join(root, doc.path), 'line 2\r\n')
  assert.throws(() => save(root, doc.path, doc.version, 'replace'), /CONFLICT/)
  assert.equal(readFileSync(join(root, doc.path), 'utf8'), 'line 2\r\n')
  writeFileSync(join(tmp, 'private'), 'offline')
  assert.throws(() => read(root, '../private'), /OUTSIDE/)
  symlinkSync(tmp, join(root, 'parent'), 'junction')
  assert.throws(() => save(root, 'parent/new.txt', 'missing', 'bad'), /OUTSIDE/)
  linkSync(join(tmp, 'private'), join(root, 'hard'))
  assert.throws(() => read(root, 'hard'), /OUTSIDE/)
  assert.throws(() => local(root, 'file:stream'), /OUTSIDE/)
  writeFileSync(join(root, 'binary'), Buffer.from([0, 1]))
  assert.throws(() => read(root, 'binary'), /UNSUPPORTED/)
})
test('workspace changes include HEAD, staged, untracked and deleted paths in a subdirectory', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'git-work-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'core.autocrlf=false',
        ...args,
      ],
      { cwd },
    )
  const root = join(cwd, '子目录')
  mkdirSync(root)
  git('init', '-q')
  writeFileSync(join(root, 'file.txt'), 'before')
  writeFileSync(join(root, 'gone.txt'), 'old')
  git('add', '.')
  git('commit', '-qm', 'fixture')
  writeFileSync(join(root, 'file.txt'), 'staged')
  git('add', '.')
  writeFileSync(join(root, 'file.txt'), 'work')
  writeFileSync(join(root, 'new.txt'), 'new')
  writeFileSync(join(cwd, 'outside.txt'), 'unrelated')
  rmSync(join(root, 'gone.txt'))
  assert.deepEqual(
    (await changes(root)).sort((a, b) => a.path.localeCompare(b.path)),
    [
      { path: 'file.txt', before: 'before', after: 'work' },
      { path: 'gone.txt', before: 'old', after: '' },
      { path: 'new.txt', before: '', after: 'new' },
    ],
  )
})
