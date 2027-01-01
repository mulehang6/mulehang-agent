import { test } from 'node:test'
import assert from 'node:assert/strict'
import { current, empty, derive, submit, respond, waiting, tick, type Session } from '../src/session.ts'
import type { Mode } from '../src/permissions.ts'

const start = (mode: Mode, project = 0): Session => ({ ...empty(project), mode })

test('the same proposal is blocked or accepted according to the scope of the request', () => {
  const blocked = submit(start('auto'), '只检查依赖，不要升级')
  const accepted = submit(blocked, '升级依赖')
  assert.equal(current(blocked)?.tool, current(accepted)?.tool)
  assert.equal(current(blocked)?.approval, 'blocked')
  assert.equal(current(accepted)?.approval, 'automatic')
  assert.equal(accepted.blocks, 0)
  assert.equal(respond(blocked, '允许一次'), blocked)
})
test('read only blocks commands, default asks, full respects the trust boundary', () => {
  for (const text of ['运行类型检查', '升级依赖', '运行测试']) {
    assert.equal(current(submit(start('read'), text))?.approval, 'blocked')
  }
  assert.equal(current(submit(start('default'), '升级依赖'))?.approval, 'pending')
  assert.equal(current(submit(start('full'), '升级依赖'))?.approval, 'allowed')
  for (const mode of ['auto', 'full'] as const) assert.ok(waiting(submit(start(mode, 2), '升级依赖')))
})
test('no verdict never grants access, and a user question is not a tool approval', () => {
  const timedOut = submit(start('auto'), '模拟审查超时')
  assert.equal(current(timedOut)?.approval, 'timeout')
  assert.equal(respond(timedOut, '允许一次'), timedOut)
  const q = submit(timedOut, '问我测试范围')
  assert.ok(waiting(q))
  assert.equal(current(q)?.approval, undefined)
})
test('repeated blocks pause Auto until a user approves an eligible request', () => {
  let s = start('auto')
  for (let i = 0; i < 3; i++) s = submit(s, '只检查依赖')
  assert.equal(s.blocks, 3)
  const paused = submit(s, '运行类型检查')
  assert.ok(waiting(paused))
  assert.equal(respond(paused, '拒绝').blocks, 3)
  const resumed = respond(paused, '允许一次')
  assert.equal(resumed.blocks, 0)
  assert.equal(current(submit(resumed, '升级依赖'))?.approval, 'automatic')
})
test('permissions are scoped to the active session and clones do not inherit elevated access', () => {
  assert.equal(empty(0).mode, 'default')
  for (const mode of ['auto', 'full'] as const) assert.equal(derive(start(mode)).mode, 'default')
  assert.equal(derive(start('read')).mode, 'read')
})
test('queued commands resume after an automatic decision or manual approval without losing the draft', () => {
  for (const mode of ['default', 'auto'] as const) {
    let s = submit(start(mode), '缓存')
    s = submit(submit(s, '升级依赖'), '问我测试范围')
    s.draft = '保留草稿'
    for (let i = 0; i < 100; i++) s = tick(s)
    if (mode === 'default') s = respond(s, '拒绝')
    assert.ok(current(s)?.question)
    assert.equal(s.queue.length, 0)
    assert.equal(s.draft, '保留草稿')
  }
})
