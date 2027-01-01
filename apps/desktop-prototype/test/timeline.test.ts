import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  current,
  empty,
  history,
  initial,
  stop,
  submit,
  testRunTicks,
  tick,
  waiting,
} from '../src/session.ts'

test('the visible answer remains searchable and the pre-edit snapshot stays distinct', () => {
  const n = current(initial[0])!
  assert.match(n.reply, /12 项测试/)
  const path = 'src/lib/cache.ts'
  assert.doesNotMatch(n.review!.base[path], /expiresAt/)
  assert.match(n.review!.result[path], /expiresAt/)
})

test('stopping a live test retains partial progress and never emits a passing result', () => {
  let s = submit(empty(0), '运行测试')
  assert.equal(current(s)?.testTicks, 0)
  for (let i = 0; i < 6; i++) s = tick(s)
  const interrupted = stop(s)
  assert.equal(current(interrupted)?.testTicks, 6)
  assert.equal(current(interrupted)?.reply, '')
  assert.equal(tick(interrupted), interrupted)
})

test('simulated work precedes streaming and queued approvals remain visible afterwards', () => {
  let s = submit(submit(empty(0), '运行测试'), '升级依赖')
  for (let i = 0; i < testRunTicks; i++) s = tick(s)
  assert.equal(current(s)?.reply, '')
  s = tick(s)
  assert.ok(current(s)?.reply)
  while (s.running) s = tick(s)
  assert.match(history(s)[0].reply, /全部通过/)
  assert.ok(waiting(s))
})

test('a blocked test command never gets a live tool log', () => {
  const n = current(submit({ ...empty(0), mode: 'read' }, '运行测试'))
  assert.equal(n?.approval, 'blocked')
  assert.equal(n?.testTicks, undefined)
})
