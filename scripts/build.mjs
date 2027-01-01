import { build } from 'esbuild'
import { copyFile } from 'node:fs/promises'

const src = 'apps/desktop/src/'
const out = 'apps/desktop/dist/'
const common = { bundle: true, logLevel: 'info', target: 'es2023' }
await Promise.all([
  ...['main', 'preload'].map((name) =>
    build({
      ...common,
      entryPoints: [src + name + '/index.ts'],
      platform: 'node',
      external: ['electron'],
      outfile: out + name + '.cjs',
    }),
  ),
  build({
    ...common,
    entryPoints: [src + 'main/worker.ts'],
    platform: 'node',
    format: 'esm',
    external: ['@earendil-works/pi-coding-agent', '@lydell/node-pty', '@earendil-works/pi-ai'],
    outfile: 'packages/pi-runtime/dist/worker.mjs',
  }),
  build({
    ...common,
    entryPoints: [src + 'renderer/index.tsx'],
    minify: true,
    platform: 'browser',
    format: 'esm',
    outfile: out + 'renderer.js',
  }),
])
await copyFile(src + 'renderer/index.html', out + 'index.html')
