import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Pi tree keeps the source intact when branching before or at a user entry', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'pi-tree-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  process.env.PI_CODING_AGENT_DIR = cwd
  process.env.PI_OFFLINE = '1'
  delete process.env.PI_CODING_AGENT_SESSION_DIR
  const { SessionManager } = await import('@earendil-works/pi-coding-agent')
  const { start } = await import('../src/live.ts')
  const { candidate, stamp } = await import('../src/index.ts')
  const base = SessionManager.create(cwd)
  const user = (content: string) => base.appendMessage({ role: 'user', content, timestamp: Date.now() })
  user('first')
  const second = user('second')
  base.appendSessionInfo('base')
  const item = candidate(base, 'base')

  for (const method of ['fork', 'clone', 'navigate'] as const) {
    let draft: string | undefined
    const live = await start({ cwd, mode: 'readonly', item, expected: stamp(item.path) }, (s) => {
      if (s.draft !== undefined) draft = s.draft
    })
    try {
      const original = readFileSync(item.path) // Pi may append a thinking-level entry upon activation.
      await live.act({ kind: 'tree', handle: item.row.handle, method, value: second })
      const text = live.state.lines.map((l) => l.text)
      assert.deepEqual(text, method === 'clone' ? ['first', 'second'] : ['first'])
      if (method !== 'clone') assert.equal(draft, 'second')
      if (method !== 'navigate') {
        assert.notEqual(live.current().id, item.id)
        await live.act({
          kind: 'tree',
          handle: live.current().row.handle,
          method: 'rename',
          value: 'changed',
        })
        assert.equal(SessionManager.open(live.current().path).getSessionName(), 'changed')
        assert.deepEqual(readFileSync(item.path), original)
      }
      assert.equal(live.state.error, '')
    } finally {
      await live.close()
    }
  }
})
