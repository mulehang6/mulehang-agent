import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Include attribution for the staged production packages, including bundled UI libraries.
const root = 'dist/production-pi'
const notices = []
function collect(dir) {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const path = join(dir, entry.name)
    if (entry.name.startsWith('@')) {
      collect(path)
      continue
    }
    const file = join(path, 'package.json')
    if (!existsSync(file)) continue
    const meta = JSON.parse(readFileSync(file, 'utf8'))
    const title = meta.name + '@' + meta.version
    const docs = readdirSync(path, { withFileTypes: true }).filter(
      (e) => e.isFile() && /^(?:licen[cs]e|notice|copying)(?:[.-]|$)/i.test(e.name),
    )
    const license = typeof meta.license === 'string' ? meta.license : (meta.license?.type ?? 'UNKNOWN')
    const text = docs.map((e) => readFileSync(join(path, e.name), 'utf8')).join('\n')
    notices.push([title, license, text].join('\n'))
    collect(join(path, 'node_modules'))
  }
}
collect(join(root, 'node_modules'))
if (!notices.length) throw Error('No production dependency inventory')
writeFileSync(
  join(root, 'THIRD-PARTY-NOTICES.txt'),
  notices.sort().join('\n\n--------------------------\n\n'),
)
console.log('Staged', notices.length, 'package notices')
