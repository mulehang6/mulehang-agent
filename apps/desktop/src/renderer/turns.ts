import type { ViewLine } from '@mulehang/contracts'

/** A completed turn keeps its final response visible. Never fold an in-flight tool or hide a partial response. */
export function turns(lines: ViewLine[], start: number, running: boolean) {
  const result = []
  for (let index = start; index < lines.length; ) {
    const user = lines[index]?.role === 'user' ? lines[index] : undefined
    let end = index + (user ? 1 : 0)
    while (end < lines.length && lines[end]?.role !== 'user') end++
    const entries = lines.slice(index + (user ? 1 : 0), end)
    const active = running && end === lines.length
    const fold =
      !active && entries.at(-1)?.role === 'assistant' && entries.some((entry) => entry.role === 'tool')
    result.push({
      index,
      user,
      entries: fold ? entries.slice(-1) : entries,
      activity: fold ? entries.slice(0, -1) : [],
      run: lines[end - 1]?.run,
      active,
    })
    index = end
  }
  return result
}

export function elapsedTime(ms: number) {
  const seconds = Math.max(1, Math.round(ms / 1000))
  return seconds >= 60 ? Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒' : seconds + ' 秒'
}
