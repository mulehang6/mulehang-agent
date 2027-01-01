import { execFileSync } from 'node:child_process'
import { mkdtempSync, cpSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

/** Run outside the checkout so missing packaged modules cannot resolve from the development tree. */
export default function checkPackage({ appOutDir }) {
  const isolated = mkdtempSync(join(tmpdir(), 'mulehang-package-'))
  try {
    cpSync(join(appOutDir, 'resources', 'runtime'), isolated, { recursive: true })
    execFileSync(
      process.execPath,
      ['packages/pi-runtime/test/cli-smoke.mjs', join(isolated, 'packages/pi-runtime/dist/worker.mjs')],
      { stdio: 'inherit' },
    )
  } finally {
    rmSync(isolated, { recursive: true, force: true })
  }
}
