import { useEffect, useRef, useState } from 'react'
import { SquareTerminal, X } from 'lucide-react'
import { changes } from './session.ts'
import { projects, type Files } from './data.ts'
import { Icon } from './ui'
export function Console({
  project,
  disk,
  base,
  close,
}: {
  project: number
  disk: Files
  base: Files
  close: () => void
}) {
  const [lines, log] = useState<string[]>([])
  const [cmd, change] = useState('')
  const p = projects[project]
  const prompt = 'PS C:\\work\\' + p.name + '> '
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current!.scrollTop = box.current!.scrollHeight
  }, [lines])
  function run() {
    const text = cmd.trim()
    const commands: Record<string, string> = {
      'git status':
        'On branch ' +
        p.branch +
        '\n' +
        (changes(base, disk)
          .map((f) => ' M ' + f.path)
          .join('\n') || 'Working tree clean'),
      'pnpm test': project === 0 ? 'Tests  12 passed (12)' : 'No test files found.',
      ls: Object.keys(disk).join('\n'),
      pwd: prompt.slice(3, -2),
      help: 'ls · pwd · git status · pnpm test · clear',
    }
    log(
      text === 'clear'
        ? []
        : [
            ...lines,
            prompt + cmd,
            Object.hasOwn(commands, text) ? commands[text] : '这是模拟终端。输入 help 查看可用命令。',
          ],
    )
    change('')
  }
  return (
    <div className="console">
      <div className="bar">
        <SquareTerminal size={15} /> PowerShell <small>模拟终端 · {p.name}</small>
        <span className="spacer" />
        <Icon label="关闭终端" icon={X} onClick={close} />
      </div>
      <div ref={box} onClick={() => box.current?.querySelector('input')?.focus()}>
        <pre>{lines.join('\n') || '输入 help 查看可用命令。'}</pre>
        <label>
          {prompt}
          <input
            autoFocus
            aria-label="模拟终端命令"
            value={cmd}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) run()
            }}
          />
        </label>
      </div>
    </div>
  )
}
