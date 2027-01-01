import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import manifest from '../../../package.json' with { type: 'json' }

/** Run the actual package script with build and Electron stand-ins, without opening a window. */
function launch(t: TestContext, buildFails = false) {
  const cwd = mkdtempSync(join(tmpdir(), 'mulehang-launch-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))

  const windows = process.platform === 'win32'
  for (const name of ['pnpm', 'electron']) {
    writeFileSync(
      join(cwd, windows ? `${name}.cmd` : name),
      windows
        ? `@echo off\r\n"%TEST_NODE%" step.cjs ${name} %*\r\n`
        : `#!/bin/sh\nexec "$TEST_NODE" step.cjs ${name} "$@"\n`,
      { mode: 0o755 },
    )
  }
  writeFileSync(join(cwd, 'step.cjs'), `
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { dirname } = require('node:path')
const main = ${JSON.stringify(manifest.main)}
const [name, ...args] = process.argv.slice(2)
if (name === 'pnpm') {
  assert.deepEqual(args, ['run', 'build'])
  if (process.env.TEST_BUILD_FAILS === '1') process.exit(7)
  fs.mkdirSync(dirname(main), { recursive: true })
  fs.writeFileSync(main, '')
} else {
  assert.deepEqual(args, ['.'])
  assert.ok(fs.existsSync(main))
  console.log('Electron received the built app')
}
`)
  return spawnSync(manifest.scripts.desktop, {
    cwd,
    shell: true,
    encoding: 'utf8',
    timeout: 10000,
    env: {
      ...process.env,
      PATH: [cwd, process.env.PATH].join(delimiter),
      TEST_NODE: process.execPath,
      TEST_BUILD_FAILS: buildFails ? '1' : '0',
    },
  })
}

test('desktop builds the entry before launching Electron from a clean directory', (t) => {
  const result = launch(t)
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /Electron received the built app/)
})

test('desktop stops before launching Electron when the build fails', (t) => {
  const result = launch(t, true)
  assert.ifError(result.error)
  assert.equal(result.status, 7, result.stderr)
  assert.equal(result.stdout, '')
})
