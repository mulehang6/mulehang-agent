import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  alignRows,
  changeLeaf,
  current,
  derive,
  diff,
  empty,
  history,
  initial,
  navigate,
  respond,
  stop,
  submit,
  tick,
  waiting,
} from '../src/session.ts'
import { before, after, paths } from '../src/data.ts'

test('switching the active node preserves sibling branches', () => {
  const first = initial[0]
  const branch = navigate(first, first.nodes[0], true)
  assert.equal(branch.draft, first.nodes[0].prompt)
  const second = submit(branch, '测试')
  assert.equal(second.nodes.length, 2)
  assert.equal(history(second).length, 1)
  assert.equal(history(navigate(second, first.nodes[0], false))[0], first.nodes[0])
})
test('fork and clone have independent conversations and the same working directory', () => {
  const s = submit(initial[0], '请问我')
  const done = respond(s, '仅正常流程')
  const fork = derive(done, current(done))
  const clone = derive(done)
  assert.equal(fork.draft, '请问我')
  assert.equal(history(fork).length, 1)
  assert.equal(history(clone).length, 2)
  assert.notEqual(clone.id, s.id)
  assert.equal(clone.project, s.project)
  assert.notEqual(current(changeLeaf(clone, { reply: 'new' }))?.reply, current(done)?.reply)
})
test('approval gates further submissions until resolved', () => {
  const pending = submit(empty(1), '升级依赖')
  assert(waiting(pending))
  assert.equal(submit(pending, 'do it'), pending)
  assert.equal(current(respond(pending, '拒绝'))?.approval, 'denied')
  assert.equal(current(respond(pending, '允许一次'))?.approval, 'allowed')
})
test('follow-ups respect queue priority and retain drafts on cancel', () => {
  const s = submit(submit(empty(1), 'hello'), '运行测试')
  const t = submit({ ...s, steer: true }, '缓存')
  assert.deepEqual(t.queue, ['缓存', '运行测试'])
  assert.equal(stop(t).draft, '缓存\n运行测试')
  let state = { ...t, draft: '尚未提交' }
  for (let i = 0; i < 200; i++) state = tick(state)
  assert.deepEqual(
    history(state).map((n) => n.prompt),
    ['hello', '缓存', '运行测试'],
  )
  assert.equal(state.draft, '尚未提交')
  assert(!state.running)
})
test('diff reconstructs both snapshots and does not mutate them', () => {
  for (const path of paths) {
    const rows = diff(before[path], after[path])
    assert.equal(
      rows
        .filter((r) => r.line)
        .map((r) => r.text)
        .join('\n'),
      after[path],
    )
    assert.equal(
      rows
        .filter((r) => r.old)
        .map((r) => r.text)
        .join('\n'),
      before[path],
    )
  }
})
test('side-by-side diffs keep identical lines in the same row', () => {
  const pairs = alignRows(diff('a\nb\nc', 'a\nx\ny\nc'))
  assert.equal(pairs[2][0], null)
  assert.equal(pairs[3][0]?.text, pairs[3][1]?.text)
})
