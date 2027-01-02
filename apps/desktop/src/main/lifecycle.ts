import type { Live, TerminalView } from '@mulehang/contracts'

/** Single-flight activation. A rejected or cancelled start never poisons a later attempt. */
export class Activations<T> {
  private starts = new Map<string, Promise<T>>()
  run(key: string, start: () => Promise<T>) {
    const existing = this.starts.get(key)
    if (existing) return existing
    const task = Promise.resolve()
      .then(start)
      .finally(() => this.starts.delete(key))
    this.starts.set(key, task)
    return task
  }
  has(key: string) {
    return this.starts.has(key)
  }
}

/** Only background, persisted sessions without interactive work can be suspended. */
export function canSuspend(live: Live, terms: TerminalView[], stamp: string | undefined) {
  return (
    !!stamp &&
    stamp !== 'new' &&
    !live.running &&
    !live.pending.length &&
    !live.queue.length &&
    !live.changes.length &&
    !terms.length &&
    !live.error &&
    live.mode === 'default'
  )
}
