import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isRequest } from '@mulehang/contracts'

test('only scoped requests can cross the preload boundary', () => {
  assert.ok(isRequest({ v: 1, op: 'list', source: 'choose' }))
  assert.ok(isRequest({ v: 1, op: 'open', handle: 'a'.repeat(64) }))
  for (const item of [
    null,
    {},
    { v: 2, op: 'list', source: 'default' },
    { v: 1, op: 'list', source: '../' },
    { v: 1, op: 'list', source: 'choose', path: 'x' },
    { v: 1, op: 'open', handle: 'C:/session.jsonl' },
    { v: 1, op: 'open', handle: 'b'.repeat(65) },
  ]) {
    assert.equal(isRequest(item), false)
  }
})
