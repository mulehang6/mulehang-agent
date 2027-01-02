import { useMemo, useState } from 'react'
import { ChevronRight, FileDiff, FileText, ChevronsUpDown } from 'lucide-react'
import { diffLines } from 'diff'
import type { Change } from '@mulehang/contracts'

/** Bound the work per snapshot and omit counts when a diff cannot be computed in time. */
function Stats({ before, after, unavailable }: Change) {
  const count = useMemo(() => {
    if (unavailable || before.length + after.length > 500000) return
    const chunks = diffLines(before, after, { timeout: 15, maxEditLength: 1500 })
    if (!chunks) return
    let added = 0,
      removed = 0
    for (const c of chunks) {
      if (c.added) added += c.count
      if (c.removed) removed += c.count
    }
    return { added, removed }
  }, [before, after, unavailable])
  return (
    count && (
      <span className="counts">
        <span className="green">+{count.added}</span>
        <em>−{count.removed}</em>
      </span>
    )
  )
}

export function ChangeSummary({
  changes,
  file,
  review,
}: {
  changes: Change[]
  file: (path: string) => void
  review: () => void
}) {
  const [expanded, show] = useState(true)
  return (
    <section className="changes">
      <div className="bar">
        <button aria-expanded={expanded} onClick={() => show(!expanded)}>
          {changes.length} 个文件已变更
          <ChevronsUpDown />
        </button>
        <button onClick={review}>
          <FileDiff />
          打开差异
        </button>
      </div>
      {expanded &&
        changes.map((change) => (
          <button key={change.path} title={change.path} onClick={() => file(change.path)}>
            <ChevronRight />
            <FileText />
            <span className="path">{change.path}</span>
            <Stats {...change} />
          </button>
        ))}
    </section>
  )
}
