import type { Session } from './session.ts'

// Sidebar metadata belongs to the desktop, independent of Pi's message tree.
export type Shelf = 'working' | 'settled' | 'snoozed'
export type Placement = 'settled' | 'working' | number
export type Placements = Record<string, Placement>

export function shelf(value?: Placement): Shelf {
  return typeof value === 'number' ? 'snoozed' : (value ?? 'working')
}

/** Only update placement so undo never rolls back messages or draft edits. */
export function place(previous: Placements, ids: string[], target: Placement): Placements {
  const next = { ...previous }
  for (const id of ids) next[id] = target
  return next
}

/** A sweep selects a contiguous range in display order, even over skipped pointer events. */
export function range(ids: string[], start: string, end: string) {
  const a = ids.indexOf(start),
    b = ids.indexOf(end)
  if (a < 0 || b < 0) return []
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/** Preserve the relative order of the remaining cards, including collapsed ones. */
export function reorder(items: Session[], from: string, to: string, after: boolean) {
  const item = items.find((x) => x.id === from)
  if (!item || from === to) return items
  const others = items.filter((x) => x !== item)
  const index = others.findIndex((x) => x.id === to)
  if (index < 0) return items
  return others.toSpliced(index + Number(after), 0, item)
}
