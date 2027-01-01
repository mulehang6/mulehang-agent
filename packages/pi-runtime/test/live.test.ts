import { test } from 'node:test'
import { mkdtempSync, writeFileSync, rmSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import type { Prompt } from '@mulehang/contracts'

/** Real Pi, temporary provider, real filesystem. No user configuration. */
test(
  'stream, execute, reject stale approval, cancel, deduplicate and detect CLI edits',
  { timeout: 35000 },
  async (t) => {
    const home = mkdtempSync(join(tmpdir(), 'mule-live-'))
    const cwd = join(home, 'project')
    mkdirSync(cwd)
    process.env.PI_OFFLINE = '1'
    process.env.PI_CODING_AGENT_DIR = home
    delete process.env.PI_CODING_AGENT_SESSION_DIR
    const { start } = await import('../src/live.ts')
    let count = 0
    const reviews: unknown[] = []
    const server = createServer(async (req, res) => {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const { messages, tools } = JSON.parse(raw)
      count++
      if (JSON.stringify(messages.at(-1).content).includes('wait')) return
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      function send(delta: unknown, finish_reason: string | null = null) {
        res.write(
          'data: ' +
            JSON.stringify({
              id: 'p',
              object: 'chat.completion.chunk',
              model: 'test',
              created: 1,
              choices: [{ index: 0, delta, finish_reason }],
            }) +
            '\n\n',
        )
      }
      send({ role: 'assistant' })
      if (count > 5 && JSON.stringify(messages[0]).includes('security reviewer')) {
        reviews.push({ tools: tools?.length ?? 0, size: messages.length })
        send({
          content: JSON.stringify({ allow: JSON.stringify(messages.at(-1)).includes('run tests now') }),
        })
        send({}, 'stop')
      } else if (count > 5 && messages.at(-1).role === 'user') {
        send({
          tool_calls: [
            {
              index: 0,
              id: 'cmd' + count,
              type: 'function',
              function: {
                name: process.platform === 'win32' ? 'powershell' : 'bash',
                arguments: JSON.stringify({ command: 'npm test' }),
              },
            },
          ],
        })
        send({}, 'tool_calls')
      } else if (count < 3) {
        const data =
          count === 1 ? { path: 'hello.txt', content: 'OK' } : { command: 'echo denied > denied.txt' }
        send({
          tool_calls: [
            {
              index: 0,
              id: 'call' + count,
              type: 'function',
              function: {
                name: count === 1 ? 'write' : process.platform === 'win32' ? 'powershell' : 'bash',
                arguments: JSON.stringify(data),
              },
            },
          ],
        })
        send({}, 'tool_calls')
      } else {
        send({ content: 'fine' })
        send({}, 'stop')
      }
      res.end('data: [DONE]\n\n')
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
      server.closeAllConnections()
      server.close()
      rmSync(home, { recursive: true, force: true })
    })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    writeFileSync(
      join(home, 'models.json'),
      JSON.stringify({
        providers: {
          local: {
            api: 'openai-completions',
            apiKey: 'local',
            baseUrl: 'http://127.0.0.1:' + address.port + '/v1',
            models: [{ id: 'test', contextWindow: 32000, maxTokens: 1000 }],
          },
        },
      }),
    )
    writeFileSync(
      join(home, 'settings.json'),
      JSON.stringify({ defaultProvider: 'local', defaultModel: 'test', retry: { enabled: false } }),
    )
    const runtime = await start({ cwd, mode: 'default' }, () => {})
    const { state } = runtime
    const handle = runtime.current().row.handle
    const message = (text: string): Prompt => ({
      kind: 'submit',
      handle,
      requestId: crypto.randomUUID(),
      behavior: 'prompt',
      images: [],
      text,
    })
    async function until(ready: () => boolean) {
      for (let i = 0; i < 250; i++) {
        if (ready()) return
        await wait(20)
      }
      throw Error(
        JSON.stringify({
          error: state.error,
          stage: state.stage,
          lines: state.lines,
          count,
          models: state.models,
        }),
      )
    }
    try {
      const first = message('start')
      await runtime.act(first)
      await runtime.act(first)
      await until(() => state.pending.length === 1)
      assert.equal(readFileSync(join(cwd, 'hello.txt'), 'utf8'), 'OK')
      assert.equal(state.changes.length, 1)
      const answer = { kind: 'answer', handle, id: state.pending[0]!.id, answer: null } as const
      await runtime.act(answer)
      await assert.rejects(runtime.act(answer), /STALE_APPROVAL/)
      await until(() => !state.running)
      assert.throws(() => readFileSync(join(cwd, 'denied.txt')))
      assert.equal(count, 3)
      assert.equal(state.lines.at(-1)?.text, 'fine')
      await runtime.act(message('wait'))
      await until(() => count === 4)
      await runtime.act({ kind: 'stop', handle })
      await until(() => !state.running)
      const { SessionManager } = await import('@earendil-works/pi-coding-agent')
      await runtime.act(message('wait'))
      await until(() => count === 5)
      assert.equal(state.running, true)
      SessionManager.open(runtime.current().path).appendSessionInfo('CLI')
      await until(() => !state.running)
      assert.match(state.error, /外部更改/)
      assert.equal(SessionManager.open(runtime.current().path).getSessionName(), 'CLI')
      await assert.rejects(runtime.act(message('stale')), /EXTERNAL_CHANGE/)
    } finally {
      await runtime.close()
    }

    // Compare identical actions with two review responses using a harmless local fixture.
    process.env.npm_config_offline = 'true'
    process.env.npm_config_cache = join(home, 'cache')
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({ name: 'test-project', version: '1.0.0', scripts: { test: 'node test.cjs' } }),
    )
    writeFileSync(join(cwd, 'test.cjs'), "require('node:fs').writeFileSync('tested','yes')")
    const auto = await start({ cwd, mode: 'auto' }, () => {})
    try {
      const send = async (text: string) => {
        await auto.act({ ...message(text), handle: auto.current().row.handle })
        await until(() => !auto.state.running)
      }
      await send('check only')
      assert.throws(() => readFileSync(join(cwd, 'tested')))
      await send('run tests now')
      assert.deepEqual(reviews, [
        { tools: 0, size: 2 },
        { tools: 0, size: 2 },
      ])
      assert.ok(auto.state.lines.some((l) => l.text === 'Auto 已允许'))
      assert.equal(readFileSync(join(cwd, 'tested'), 'utf8'), 'yes')
    } finally {
      await auto.close()
    }
  },
)
