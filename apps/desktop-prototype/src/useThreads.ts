import { useState, useEffect } from 'react'
import { initial } from './session.ts'
import { place, shelf, type Placements, type Placement, type Shelf } from './threads.ts'

const viewKey = 'mulehang.prototype.sidebar'
/** Standalone HTML and sandboxed previews may have no storage. */
function projectView() {
  try {
    return localStorage.getItem(viewKey) === 'project'
  } catch {
    return false
  }
}

/** Preserve sidebar preferences and undo across sidebar collapse and session changes. */
export function useThreads() {
  const [grouped, setGrouped] = useState(projectView)
  const [folded, fold] = useState<number[]>([])
  const [pins, pin] = useState<string[]>([])
  const [expanded, expand] = useState<Shelf[]>([])
  const [locations, setLocations] = useState<Placements>(() => ({
    [initial[6].id]: 'settled',
    [initial[7].id]: 'settled',
    [initial[8].id]: 'settled',
  }))
  const [undo, setUndo] = useState<{ ids: string[]; previous: Placements; target: Placement }>()
  const wakeAt = Math.min(...Object.values(locations).filter((x) => typeof x === 'number'))
  useEffect(() => {
    if (!Number.isFinite(wakeAt)) return
    const id = window.setTimeout(
      () => {
        const now = Date.now()
        setLocations((prev) =>
          place(
            prev,
            Object.keys(prev).filter((key) => {
              const until = prev[key]
              return typeof until === 'number' && until <= now
            }),
            'working',
          ),
        )
      },
      Math.max(0, wakeAt - Date.now()),
    )
    return () => clearTimeout(id)
  }, [wakeAt])
  useEffect(() => {
    if (!undo) return
    const id = window.setTimeout(() => setUndo(undefined), 5000)
    function onKey(e: KeyboardEvent) {
      if (
        e.key.toLowerCase() !== 'z' ||
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.defaultPrevented ||
        document.querySelector('[role=dialog], [role=menu]') ||
        (e.target instanceof HTMLElement && e.target.matches('textarea,input,[contenteditable]'))
      )
        return
      e.preventDefault()
      restore()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [undo])
  function restore() {
    if (!undo) return
    const { previous, ids } = undo
    setLocations((prev) => {
      const next = { ...prev }
      for (const id of ids) next[id] = previous[id] ?? 'working'
      return next
    })
    setUndo(undefined)
  }
  function move(ids: string[], target: Placement) {
    if (!ids.length) return
    setUndo({ ids, previous: locations, target })
    setLocations((prev) => place(prev, ids, target))
  }
  function reveal(id: string, project: number) {
    fold((old) => old.filter((i) => i !== project))
    const key = shelf(locations[id])
    if (key !== 'working') expand((old) => (old.includes(key) ? old : [...old, key]))
  }
  function resume(id: string, project: number) {
    if (shelf(locations[id]) !== 'working') {
      setLocations((prev) => place(prev, [id], 'working'))
      if (undo?.ids.includes(id)) setUndo(undefined)
    }
    fold((old) => old.filter((i) => i !== project))
  }
  function view(byProject: boolean) {
    setGrouped(byProject)
    fold([])
    try {
      localStorage.setItem(viewKey, byProject ? 'project' : 'default')
    } catch {
      /* in-memory only */
    }
  }
  return {
    grouped,
    view,
    folded,
    fold,
    pins,
    pin,
    expanded,
    expand,
    locations,
    move,
    undo,
    restore,
    reveal,
    resume,
  }
}
