import { useLayoutEffect, useRef, useState } from 'react'
import { CheckCheck, Copy, Folder, Pencil, Pin, PinOff, Undo2, GitFork, Unplug } from 'lucide-react'
import type { SessionRow } from '@mulehang/contracts'
import type { Desk } from './session.ts'

export type Target = { row: SessionRow; x: number; y: number }

/** Keep focus and every command bound to the clicked row, including a background session. */
export function SessionMenu({
  target,
  d,
  close,
  move,
}: {
  target: Target
  d: Desk
  close: () => void
  move: (keys: string[], place: 'working' | 'settled' | 'pinned') => Promise<void>
}) {
  const { row, x, y } = target
  const key = row.handle,
    live = d.state.live[key],
    place = d.state.prefs.places[key]
  const pinned = place === 'pinned',
    settled = place === 'settled'
  const [editing, rename] = useState(false)
  const [name, setName] = useState(live?.title || row.title)
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    if (!editing) {
      el.style.left = Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + 'px'
      el.style.top = Math.max(8, Math.min(y, innerHeight - el.offsetHeight - 8)) + 'px'
      el.querySelector('button')?.focus()
    } else {
      el.style.left = ''
      el.style.top = ''
      el.querySelector('input')?.select()
    }
    const dismiss = () => close()
    window.addEventListener('blur', dismiss)
    window.addEventListener('resize', dismiss)
    return () => {
      window.removeEventListener('blur', dismiss)
      window.removeEventListener('resize', dismiss)
      el.close()
    }
  }, [editing])
  function choose(fn: () => unknown) {
    close()
    void fn()
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      d.setError('无法写入剪贴板')
    }
  }
  async function apply(method: 'rename' | 'clone') {
    if (key !== d.key) await d.open(row)
    const value = method === 'rename' ? name.trim() : live?.leaf
    if (!value) return
    await d.tree(method, value, key)
  }
  return (
    <dialog
      ref={dialog}
      className={editing ? 'rename' : 'context'}
      aria-label={editing ? '重命名会话' : '会话操作'}
      onCancel={close}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onKeyDown={(e) => {
        if (editing || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        const buttons = [...e.currentTarget.querySelectorAll('button:enabled')] as HTMLButtonElement[]
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
        buttons[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? buttons.length - 1
              : (i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        ]?.focus()
      }}
    >
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) choose(() => apply('rename'))
          }}
        >
          <h2>重命名会话</h2>
          <input
            aria-label="会话名称"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={160}
          />
          <div className="bar">
            <span className="spacer" />
            <button type="button" onClick={close}>
              取消
            </button>
            <button className="primary" disabled={!name.trim()}>
              保存
            </button>
          </div>
        </form>
      ) : (
        <div role="menu">
          <button
            role="menuitem"
            onClick={() => choose(() => move([key], pinned ? 'working' : 'pinned'))}
          >
            {pinned ? <PinOff /> : <Pin />}
            {pinned ? '取消置顶' : '置顶'}
          </button>
          <button
            role="menuitem"
            onClick={() => choose(() => move([key], settled ? 'working' : 'settled'))}
          >
            {settled ? <Undo2 /> : <CheckCheck />}
            {settled ? 'Un-settle' : 'Settle'}
          </button>
          <hr />
          <button role="menuitem" disabled={live?.running} onClick={() => rename(true)}>
            <Pencil />
            重命名
          </button>
          {live?.leaf && (
            <button role="menuitem" disabled={live.running} onClick={() => choose(() => apply('clone'))}>
              <GitFork />
              复制当前分支
            </button>
          )}
          <button role="menuitem" onClick={() => choose(() => copy(name))}>
            <Copy />
            复制会话标题
          </button>
          <button role="menuitem" disabled={!row.cwd} onClick={() => choose(() => copy(row.cwd))}>
            <Folder />
            复制项目路径
          </button>
          {live && (
            <>
              <hr />
              <button
                role="menuitem"
                disabled={live.running || !!d.state.terms[key]?.some((t) => !t.closed)}
                onClick={() => choose(() => d.recover(key))}
              >
                <Unplug />
                释放会话
              </button>
            </>
          )}
        </div>
      )}
    </dialog>
  )
}
