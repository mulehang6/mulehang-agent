import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL, fileURLToPath } from 'node:url'

const home = mkdtempSync(join(tmpdir(), 'mulehang-cli-'))
const dir = join(home, '项目')
const worker = pathToFileURL(resolve(process.argv[2] ?? 'packages/pi-runtime/dist/worker.mjs')).href
const cli = fileURLToPath(
  new URL('bundle/cli.js', import.meta.resolve('@earendil-works/pi-coding-agent')),
)
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  HOME: home,
  USERPROFILE: home,
  TEMP: home,
  TMP: home,
  TMPDIR: home,
  PI_CODING_AGENT_DIR: join(home, 'agent'),
  PI_OFFLINE: '1',
  PI_SKIP_VERSION_CHECK: '1',
  PI_SKIP_STARTUP_UPDATE: '1',
  NO_COLOR: '1',
}

/** CLI and each worker have their own process and cannot read a developer's model credentials. */
function child(args, input) {
  const result = spawnSync(process.execPath, args, {
    input,
    encoding: 'utf8',
    cwd: dir,
    env,
    timeout: 30000,
  })
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}

/** Exercise the built entry with a Node stand-in for Electron's parent port. */
function request(data) {
  const response = child(
    [
      '--input-type=module',
      '-e',
      `
   import {EventEmitter} from 'node:events'
   import {readFileSync} from 'node:fs'
   process.parentPort=new EventEmitter()
   process.parentPort.postMessage=value=>console.log(JSON.stringify(value))
   await import(process.argv[1])
   process.parentPort.emit('message',{data:JSON.parse(readFileSync(0,'utf8'))})
 `,
      worker,
    ],
    JSON.stringify(data),
  )
  const result = JSON.parse(response)
  assert.equal(result.ok, true)
  return result.value
}

try {
  mkdirSync(dir)
  process.env.PI_CODING_AGENT_DIR = env.PI_CODING_AGENT_DIR
  const { SessionManager } = await import('@earendil-works/pi-coding-agent')
  const manager = SessionManager.create(dir)
  manager.appendMessage({ role: 'user', content: '检查会话互通', timestamp: Date.now() })
  const file = manager.getSessionFile()
  const command = { type: 'set_session_name', id: 'rename', name: 'CLI 回读' }
  const out = child(
    [
      cli,
      '--mode',
      'rpc',
      '--session',
      file,
      '--no-extensions',
      '--no-skills',
      '--no-themes',
      '--no-prompt-templates',
    ],
    JSON.stringify(command) + '\n',
  )
  assert.ok(
    out.split('\n').some((line) => {
      const msg = JSON.parse(line)
      return msg.id === 'rename' && msg.success
    }),
  )
  const before = readFileSync(file)
  const [item] = request({ v: 1, op: 'list' })
  assert.equal(item.row.title, command.name)
  const snapshot = request({ v: 1, op: 'open', path: item.path, id: item.id })
  assert.deepEqual(snapshot.lines, [{ role: 'user', text: '检查会话互通' }])
  assert.equal(snapshot.leaf, SessionManager.open(file).getLeafId())
  assert.deepEqual(readFileSync(file), before)
  console.log('PASS CLI rename → built worker list/open → matching active leaf and unchanged file')
} finally {
  rmSync(home, { recursive: true, force: true })
}
