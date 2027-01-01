import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'

// Both passes use the exact same NSIS template, builder version and application tree.
// On Linux we can extract the generated uninstaller without executing a Windows program.
if (process.platform !== 'linux') throw Error('Use package:win on Windows')
const require = createRequire(import.meta.url)
const { UninstallerReader } = require('app-builder-lib/out/targets/nsis/nsisUtil')
const tmp = mkdtempSync(resolve('release', 'nsis-'))
async function compile(out, uninstaller, build) {
  const script = join(tmp, 'pass.nsi')
  const lines = ['!ifdef UNINSTALLER_OUT_FILE', '!undef UNINSTALLER_OUT_FILE', '!endif']
  if (build) lines.push('!define BUILD_UNINSTALLER')
  lines.push('!define UNINSTALLER_OUT_FILE "' + uninstaller + '"', '!include "installer.nsi"')
  writeFileSync(script, lines.join('\n') + '\n')
  execFileSync(
    resolve('node_modules/.bin/electron-builder'),
    [
      '--config',
      'electron-builder.yml',
      '--config.directories.output=' + out,
      '--config.nsis.script=' + script,
      '--prepackaged',
      resolve('release/win-unpacked'),
      '--win',
      'nsis',
      '--x64',
      '--publish',
      'never',
    ],
    { stdio: 'inherit' },
  )
}
try {
  const uninstaller = join(tmp, 'uninstall.exe')
  await compile(tmp, '$TEMP\\MulehangUninstall.exe', true)
  const files = readdirSync(tmp).filter((f) => f.endsWith('.exe'))
  if (files.length !== 1) throw Error('Expected one NSIS bootstrap')
  await UninstallerReader.exec(join(tmp, files[0]), uninstaller)
  if (statSync(uninstaller).size < 10000) throw Error('Incomplete uninstaller')
  await compile(resolve('release'), uninstaller, false)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
