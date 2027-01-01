import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, writeFileSync, existsSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import type { AgentSession } from '@earendil-works/pi-coding-agent'
import type { Live } from '@mulehang/contracts'
import { Dialogs, review, tools } from '../src/guard.ts'

test('review uses a separate context, denies malformed decisions, secrets and cancellation', async () => {
  const requests: string[] = []
  let response = '{"allow":true}'
  const session = {
    model: {},
    modelRuntime: {
      completeSimple: async (_m: unknown, c: unknown) => {
        requests.push(JSON.stringify(c))
        return { stopReason: 'stop', content: [{ type: 'text', text: response }] }
      },
    },
  } as unknown as AgentSession
  assert.equal(await review(session, 'upgrade dependencies', 'pnpm update'), true)
  assert.equal(requests[0]!.includes('"tools":'), false)
  response = 'yes, allow'
  assert.equal(await review(session, 'check only', 'pnpm update'), false)
  response = '{"allow":false}'
  assert.equal(await review(session, 'check only', 'pnpm update'), false)
  assert.equal(await review(session, 'token=secret', 'pnpm update'), false)
  assert.equal(await review(session, 'upgrade', 'pnpm update', AbortSignal.abort()), false)
  assert.equal(requests.length, 3)
})

test('read-only definition list, sensitive paths, modified arguments and one-shot consent', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'guard-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const state = { pending: [], changes: [], mode: 'readonly', lines: [] } as unknown as Live
  const dialogs = new Dialogs(state, () => {})
  const ctx = {
    cwd,
    state,
    dialogs,
    session: () => ({}) as AgentSession,
    run: () => '',
    request: () => '',
    check: () => {},
    emit: () => {},
  }
  assert.deepEqual(
    tools(ctx).map((t) => t.name),
    ['read', 'ls', 'grep'],
  )
  state.mode = 'default'
  const write = tools(ctx).find((t) => t.name === 'write')!
  const exec = (args: Record<string, string>) =>
    write.execute('x', args, undefined, undefined, {} as never)
  await assert.rejects(exec({ path: '.env', content: 'X' }), /PROTECTED_PATH/)
  await assert.rejects(exec({ path: '../bad', content: 'X' }), /OUTSIDE/)
  const args = { path: 'package.json', content: '{}' }
  const waiting = exec(args)
  const id = state.pending[0]!.id
  args.path = 'unexpected.txt'
  dialogs.answer(id, '允许一次')
  await waiting
  assert.ok(existsSync(join(cwd, 'package.json')))
  assert.ok(!existsSync(join(cwd, 'unexpected.txt')))
  assert.throws(() => dialogs.answer(id, '允许一次'), /STALE_APPROVAL/)
  const cancel = new AbortController()
  const question = dialogs.ask({ title: 'test', message: '' }, { signal: cancel.signal })
  cancel.abort()
  assert.equal(await question, null)
  assert.deepEqual(state.pending, [])
})

test('project skills, command discovery and extension execution require the matching trust state', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'mule-trust-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  process.env.PI_OFFLINE = '1'
  process.env.PI_CODING_AGENT_DIR = home
  delete process.env.PI_CODING_AGENT_SESSION_DIR
  const cwd = join(home, 'project')
  const ext = join(cwd, '.pi', 'extensions')
  const skills = join(cwd, '.pi', 'skills', 'demo')
  mkdirSync(ext, { recursive: true })
  mkdirSync(skills, { recursive: true })
  writeFileSync(
    join(ext, 'probe.ts'),
    "export default (pi) => pi.registerCommand('check-demo',{description:'fixture',handler:async()=>{}})",
  )
  writeFileSync(join(skills, 'SKILL.md'), '---\nname: demo\ndescription: temp skill\n---\nhello')
  const { start } = await import('../src/live.ts')
  const { ProjectTrustStore } = await import('@earendil-works/pi-coding-agent')
  const trust = new ProjectTrustStore(home)
  trust.set(cwd, false)
  await assert.rejects(
    start({ cwd, mode: 'full' }, () => {}),
    /Pi 已禁止/,
  )
  const limited = await start({ cwd, mode: 'readonly' }, () => {})
  assert.ok(!limited.state.commands.includes('/check-demo'))
  await limited.close()
  trust.set(cwd, true)
  const enabled = await start({ cwd, mode: 'full' }, () => {})
  try {
    assert.ok(enabled.state.commands.includes('/check-demo'))
    assert.ok(enabled.state.commands.includes('/skill:demo'))
  } finally {
    await enabled.close()
  }
})
