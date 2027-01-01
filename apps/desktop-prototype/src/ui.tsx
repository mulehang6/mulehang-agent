import { type ReactNode, type ButtonHTMLAttributes } from 'react'
import { Menu } from '@base-ui/react/menu'
import { Dialog } from '@base-ui/react/dialog'
import { Check, X, type LucideIcon } from 'lucide-react'
import type { changes } from './session.ts'

export function Brand({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M2 24V8l5-3 9 10 9-10 5 3v16l-6 3V15l-8 9-8-9v12z" fill="#a9a0ff" />
      <path d="m7 5 9 10v9L2 8z" fill="#dad7ff" />
      <path d="m25 5 5 3-14 16v-9z" fill="#9081fc" />
    </svg>
  )
}
export function Icon({
  icon: Glyph,
  label,
  size = 16,
  ...props
}: { icon: LucideIcon; label: string; size?: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} title={label} aria-label={label} className={'icon ' + (props.className ?? '')}>
      <Glyph size={size} />
    </button>
  )
}

type Choice = { label: string; icon?: LucideIcon; action: () => void; checked?: boolean; hint?: string }
export function Pick({
  label,
  children,
  items,
  side = 'bottom',
  className = '',
  align = 'start',
}: {
  label: string
  children: ReactNode
  items: Choice[]
  side?: 'top' | 'bottom'
  className?: string
  align?: 'start' | 'end'
}) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={label} title={label} className={'picker ' + className}>
        {children}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="layer" side={side} align={align} sideOffset={6}>
          <Menu.Popup className="pop">
            {items.map(({ label, icon: Glyph, action, checked, hint }) => (
              <Menu.Item key={label} onClick={action}>
                {Glyph && <Glyph size={15} />}
                {label}
                {hint && <small>{hint}</small>}
                {checked && <Check size={14} />}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(o) => {
        if (!o) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="backdrop" />
        <Dialog.Popup className="modal">
          <div className="bar">
            <Dialog.Title>{title}</Dialog.Title>
            <Icon icon={X} label="关闭" onClick={close} />
          </div>
          <div className="modalBody">{children}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export type Change = ReturnType<typeof changes>[number]
export function Stats({ files }: { files: Change[] }) {
  return (
    <span className="stats">
      <b>+{files.reduce((a, f) => a + f.added, 0)}</b>
      <i>−{files.reduce((a, f) => a + f.removed, 0)}</i>
    </span>
  )
}
export function FileName({ path }: { path: string }) {
  const name = path.split('/').pop()!
  return (
    <span className="filename">
      <b className={'filetype ' + (name.endsWith('tsx') ? 'tsx' : '')}>
        {name.endsWith('tsx') ? 'TSX' : name.split('.').pop()?.toUpperCase().slice(0, 2)}
      </b>
      <span>{name}</span>
    </span>
  )
}
export type Overlay = 'settings' | 'tree' | 'fork' | 'search' | 'help' | 'project' | null
export type Panel = 'files' | 'diff' | null
