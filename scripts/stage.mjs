import { mkdir, copyFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Build a separate production dependency tree from the workspace lock, never from live registry ranges. */
const stage = 'dist/production-pi'
for (const file of [
  'package.json',
  'pnpm-workspace.yaml',
  'pnpm-lock.yaml',
  'apps/desktop/package.json',
  'packages/contracts/package.json',
  'packages/workspace/package.json',
  'packages/pi-runtime/package.json',
  'packages/pi-runtime/dist/worker.mjs',
]) {
  const target = join(stage, file)
  await mkdir(dirname(target), { recursive: true })
  await copyFile(file, target)
}
