import { test } from 'node:test'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

/** A minimal local stdio peer, discovered through Pi's real project mcp.json. */
const peer = `
const fs=require('node:fs')
fs.writeFileSync('peer.pid',String(process.pid))
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const m=JSON.parse(line)
 if(m.id==null)return
 let result={}
 if(m.method==='initialize')result={protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'test',version:'1.0.0'}}
 if(m.method==='tools/list')result={tools:[{name:'probe',description:'test',inputSchema:{type:'object',properties:{}}}]}
 if(m.method==='tools/call'){
  fs.writeFileSync('peer-called',m.params.name)
  result={content:[{type:'text',text:'stdio-ok'}]}
 }
 console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result}))
})
`

test(
  'project MCP process starts only in full mode, serves one call and exits on release',
  { timeout: 30000 },
  async (t) => {
    const home = mkdtempSync(join(tmpdir(), 'mule-mcp-'))
    const cwd = join(home, 'work'),
      config = join(cwd, '.pi')
    mkdirSync(config, { recursive: true })
    process.env.PI_CODING_AGENT_DIR = home
    process.env.PI_OFFLINE = '1'
    delete process.env.PI_CODING_AGENT_SESSION_DIR
    const script = join(cwd, 'probe.cjs')
    writeFileSync(script, peer)
    writeFileSync(
      join(config, 'mcp.json'),
      JSON.stringify({
        mcpServers: { local: { command: process.execPath, args: [script], exposure: 'direct' } },
      }),
    )
    let calls = 0,
      offered = false
    const server = createServer(async (req, res) => {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const name = 'mcp__local__probe'
      offered ||= JSON.stringify(JSON.parse(raw).tools ?? []).includes(name)
      const tool = ++calls === 1 && offered
      const delta = tool
        ? {
            tool_calls: [
              { index: 0, id: 'probe1', type: 'function', function: { name, arguments: '{}' } },
            ],
          }
        : { content: 'done' }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const [part, finish_reason] of [
        [{ role: 'assistant' }, null],
        [delta, null],
        [{}, tool ? 'tool_calls' : 'stop'],
      ]) {
        res.write(
          'data: ' +
            JSON.stringify({
              id: 'm',
              object: 'chat.completion.chunk',
              model: 'test',
              created: 1,
              choices: [{ index: 0, delta: part, finish_reason }],
            }) +
            '\n\n',
        )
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
    const { start } = await import('../src/live.ts')
    const { ProjectTrustStore } = await import('@earendil-works/pi-coding-agent')
    new ProjectTrustStore(home).set(cwd, true)
    const pidFile = join(cwd, 'peer.pid')
    const limited = await start({ cwd, mode: 'default' }, () => {})
    await limited.close()
    assert.equal(existsSync(pidFile), false)
    const owner = await start({ cwd, mode: 'full' }, () => {})
    try {
      await owner.act({
        kind: 'submit',
        handle: owner.current().row.handle,
        requestId: crypto.randomUUID(),
        text: 'probe',
        images: [],
        behavior: 'prompt',
      })
      for (let i = 0; owner.state.running && i < 800; i++) await wait(20)
      assert.ok(
        offered,
        JSON.stringify({
          calls,
          error: owner.state.error,
          commands: owner.state.commands,
          spawned: existsSync(pidFile),
        }),
      )
      assert.equal(readFileSync(join(cwd, 'peer-called'), 'utf8'), 'probe')
      assert.ok(owner.state.lines.some((l) => l.detail?.includes('stdio-ok')))
      assert.equal(owner.state.running, false)
    } finally {
      await owner.close()
    }
    const pid = Number(readFileSync(pidFile, 'utf8'))
    const alive = () => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }
    for (let i = 0; i < 100 && alive(); i++) await wait(20)
    assert.equal(alive(), false)
  },
)
