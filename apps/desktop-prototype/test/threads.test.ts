import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, submit } from '../src/session.ts'
import { place, shelf, range, reorder, type Placements } from '../src/threads.ts'

test('settle and resume leave a pending approval, draft and streaming turn intact', () => {
  const running = submit(initial[0], '运行测试')
  const pending = { ...initial[1], draft: '保留' }
  const original: Placements = {}
  const moved = place(original, [running.id, pending.id], 'settled')
  assert.equal(shelf(original[running.id]), 'working')
  assert.equal(shelf(moved[running.id]), 'settled')
  const resumed = place(moved, [running.id], 'working')
  assert.equal(shelf(resumed[running.id]), 'working')
  assert.equal(shelf(resumed[pending.id]), 'settled')
  assert.equal(running.running, true)
  assert.equal(pending.nodes[0].approval, 'pending')
  assert.equal(pending.draft, '保留')
})
test('sweep uses visible order in either direction and stops at another shelf', () => {
  const ids = ['m', 'a', 'z', 't']
  assert.deepEqual(range(ids, 'm', 'z'), ['m', 'a', 'z'])
  assert.deepEqual(range(ids, 'z', 'm'), ['m', 'a', 'z'])
  assert.deepEqual(range(ids, 'a', 'a'), ['a'])
  assert.deepEqual(range(ids, 'a', 'other'), [])
})
test('snooze and wake change only the selected placement', () => {
  const state = place({ a: 'settled' }, ['b'], 123456)
  assert.equal(shelf(state.b), 'snoozed')
  assert.deepEqual(place(state, ['b'], 'working'), { a: 'settled', b: 'working' })
  assert.equal(state.b, 123456)
})
test('reordering preserves session objects, skips invalid destinations and supports both directions', () => {
  const [a, b, c] = initial
  const rows = [a, b, c]
  const changed = reorder(rows, a.id, c.id, true)
  assert.deepEqual(changed, [b, c, a])
  assert.equal(changed[2], a)
  assert.deepEqual(reorder(changed, a.id, b.id, false), rows)
  assert.equal(reorder(rows, a.id, 'missing', true), rows)
  assert.equal(reorder(rows, 'missing', c.id, false), rows)
  assert.equal(reorder(rows, b.id, b.id, true), rows)
})
