import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const home = mkdtempSync(join(tmpdir(), 'mulehang-test-'))
after(() => rmSync(home, { recursive: true, force: true }))
process.env.PI_CODING_AGENT_DIR = home
process.env.PI_OFFLINE = '1'
delete process.env.PI_CODING_AGENT_SESSION_DIR
const { SessionManager } = await import('@earendil-works/pi-coding-agent')
const { listSessions, readSession } = await import('../src/index.ts')

test('Pi restores only the active branch and keeps the original bytes', async () => {
  const dir = join(home, 'sessions', '中文目录')
  const manager = SessionManager.create(home, dir)
  const user = (content: string) =>
    manager.appendMessage({ role: 'user', content, timestamp: Date.now() })
  const first = user('开始')
  user('hidden sibling')
  manager.branch(first)
  user('活动分支')
  manager.appendSessionInfo('测试会话')
  const [item] = await listSessions()
  assert.ok(item)
  assert.equal(item.row.title, '测试会话')
  assert.equal(item.id, manager.getSessionId())
  assert.ok(!JSON.stringify(item.row).includes('hidden sibling'))
  const before = readFileSync(item.path)
  assert.deepEqual(await readSession(item.path, item.id), {
    leaf: manager.getLeafId(),
    lines: [
      { role: 'user', text: '开始' },
      { role: 'user', text: '活动分支' },
    ],
  })
  assert.deepEqual(readFileSync(item.path), before)
  await assert.rejects(readSession(item.path, 'another-session'), /STALE_SESSION/)
})

test('pre-v3 migration stays in memory, excludes tool output, thinking and binary content', async () => {
  const file = join(home, 'old.jsonl')
  const data = [
    { type: 'session', version: 2, id: 'legacy', cwd: home, timestamp: new Date().toISOString() },
    {
      type: 'message',
      id: 'a',
      parentId: null,
      message: {
        role: 'assistant',
        content: [
          { type: 'thinking', thinking: 'secret' },
          { type: 'text', text: 'visible' },
          { type: 'image', data: 'binary' },
        ],
      },
    },
    {
      type: 'message',
      id: 'b',
      parentId: 'a',
      message: { role: 'toolResult', toolName: 'read', content: [{ type: 'text', text: 'hidden' }] },
    },
  ]
  const bytes = data.map((value) => JSON.stringify(value)).join('\n')
  writeFileSync(file, bytes)
  assert.deepEqual((await readSession(file, 'legacy')).lines, [
    { role: 'assistant', text: 'visible\n[图片]' },
    { role: 'tool', text: 'read' },
  ])
  assert.equal(readFileSync(file, 'utf8'), bytes)
  data[1]!.parentId = 'a'
  writeFileSync(file, data.map((value) => JSON.stringify(value)).join('\n'))
  await assert.rejects(readSession(file, 'legacy'), /INVALID_TREE/)
})

test('picker overrides environment, then Pi settings, and malformed files are skipped', async () => {
  const custom = join(home, 'custom')
  const empty = join(home, 'empty')
  mkdirSync(empty)
  writeFileSync(join(empty, 'invalid.jsonl'), 'invalid')
  const manager = SessionManager.create(home, custom)
  manager.appendMessage({ role: 'user', content: 'Hello', timestamp: Date.now() })
  writeFileSync(join(home, 'settings.json'), JSON.stringify({ sessionDir: custom }))
  assert.equal((await listSessions())[0]?.row.title, 'Hello')
  process.env.PI_CODING_AGENT_SESSION_DIR = empty
  assert.deepEqual(await listSessions(), [])
  assert.equal((await listSessions(custom))[0]?.id, manager.getSessionId())
  await assert.rejects(listSessions(join(home, 'missing')))
})
