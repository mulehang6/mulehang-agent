import { project } from './session.ts'

/** The same repository initials and hue are used in the list and the breadcrumb. */
export function ProjectBadge({ cwd }: { cwd: string }) {
  const name = project(cwd)
  const parts = name.split(/[-_.\s]+/).filter(Boolean)
  const letters =
    parts.length > 1
      ? parts
          .slice(0, 2)
          .map((part) => part[0])
          .join('')
      : Array.from(name).slice(0, 2).join('')
  const hue = Array.from(name).reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) % 360, 0)
  return (
    <i aria-hidden className="project-badge" style={{ '--hue': hue } as React.CSSProperties}>
      {letters.toUpperCase()}
    </i>
  )
}
