import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ViewLine } from '@mulehang/contracts'
import { turns, elapsedTime } from '../src/renderer/turns.ts'

const user: ViewLine = { role: 'user', text: '检查缓存', duration: 12400 }
const note: ViewLine = { role: 'assistant', text: '检查中' }
const tool: ViewLine = { role: 'tool', text: 'cache.ts', name: 'read' }
const final: ViewLine = { role: 'assistant', text: '已完成' }

test('completed work folds all intermediate commentary and tools once, keeping the final reply', () => {
  const lines = [user, note, tool, note, tool, final, user, final]
  const groups = turns(lines, 0, false)
  assert.equal(groups.length, 2)
  assert.deepEqual(groups[0]?.activity, [note, tool, note, tool])
  assert.deepEqual(groups[0]?.entries, [final])
  assert.deepEqual(groups[1]?.activity, [])
  assert.deepEqual(groups[1]?.entries, [final])
  assert.equal(elapsedTime(121000), '2 分 1 秒')
})
test('streaming, interrupted and paginated turns preserve visible messages', () => {
  const active = turns([user, tool, final], 0, true)
  assert.deepEqual(active[0]?.entries, [tool, final])
  assert.deepEqual(turns([user, note, tool], 0, false)[0]?.entries, [note, tool])
  assert.deepEqual(turns([user, note, tool, final], 2, false)[0]?.activity, [tool])
  assert.deepEqual(
    turns([user, user], 0, false).map((t) => t.user),
    [user, user],
  )
  assert.deepEqual(turns([], 0, false), [])
})
