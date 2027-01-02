import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actions, settingsRequest, type Live } from '@mulehang/contracts'
import { Activations, canSuspend } from '../src/main/lifecycle.ts'

test('simultaneous operations share one activation per session and can retry after failure', async () => {
  const starts = new Activations<string | undefined>()
  let attempts = 0
  const failure = async () => {
    attempts++
    throw Error('STALE_SESSION')
  }
  const pending = starts.run('a', failure)
  assert.equal(starts.run('a', failure), pending)
  assert.equal(starts.has('a'), true)
  const other = starts.run('b', async () => 'ready')
  await assert.rejects(pending, /STALE_SESSION/)
  assert.equal(await other, 'ready')
  assert.equal(attempts, 1)
  assert.equal(starts.has('a'), false)
  assert.equal(await starts.run('a', async () => undefined), undefined)
  assert.equal(await starts.run('a', async () => 'retry'), 'retry')
})

test('only persisted default sessions with no interactive work can sleep', () => {
  const live: Live = {
    epoch: 'x',
    seq: 0,
    mode: 'default',
    running: false,
    stage: '就绪',
    error: '',
    lines: [],
    pending: [],
    queue: [],
    tree: [],
    leaf: null,
    model: '',
    models: [],
    level: '',
    levels: [],
    resources: [],
    commands: [],
    changes: [],
  }
  assert.equal(canSuspend(live, [], 'saved'), true)
  for (const stamp of [undefined, 'new']) assert.equal(canSuspend(live, [], stamp), false)
  assert.equal(canSuspend(live, [{ tab: 't', text: '', closed: false }], 'saved'), false)
  const busy: Partial<Live>[] = [
    { running: true },
    { mode: 'readonly' },
    { mode: 'auto' },
    { mode: 'full' },
    { queue: ['q'] },
    { error: 'external' },
    { pending: [{ id: 'a', title: 't', message: 'm' }] },
    { changes: [{ path: 'a', before: 'a', after: 'b' }] },
  ]
  for (const patch of busy) assert.equal(canSuspend({ ...live, ...patch }, [], 'saved'), false)
})

test('settings updates and on-demand activation cannot supply paths, placements or permission modes', () => {
  const handle = 'a'.repeat(64)
  const appearance = { group: true, light: false, compact: false }
  assert.ok(settingsRequest.safeParse({ kind: 'show', handle }).success)
  assert.ok(settingsRequest.safeParse({ kind: 'update', value: appearance }).success)
  assert.ok(actions.safeParse({ kind: 'prepare', handle }).success)
  assert.ok(actions.safeParse({ kind: 'projectEditor', handle }).success)
  assert.equal(actions.safeParse({ kind: 'projectEditor', handle, path: '/other' }).success, false)
  assert.ok(settingsRequest.safeParse({ kind: 'show', handle, resources: true }).success)
  for (const req of [
    { kind: 'show', handle: 'file.jsonl' },
    { kind: 'read', path: 'other' },
    { kind: 'update', value: { ...appearance, places: {} } },
    { kind: 'update', value: { ...appearance, group: 1 } },
    { kind: 'prepare', handle },
  ])
    assert.equal(settingsRequest.safeParse(req).success, false)
  assert.equal(actions.safeParse({ kind: 'prepare', handle, mode: 'full' }).success, false)
})
