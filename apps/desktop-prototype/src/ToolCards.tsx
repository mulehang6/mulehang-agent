import { useState, type ReactNode } from 'react'
import { ArrowUpRight, ChevronRight, FileDiff, FileText, Search, SquareTerminal } from 'lucide-react'
import { changes, testRunTicks, type Turn } from './session.ts'
import { paths } from './data.ts'
import { Stats, Icon } from './ui'
import { Syntax } from './Syntax'
import { CopyText } from './CopyText'
import type { Props } from './Chat'

type OpenFile = Props['file']

/** Display directories in a quieter tone, keeping the basename legible. */
function PathLabel({ path }: { path: string }) {
  const offset = path.lastIndexOf('/') + 1
  return (
    <span className="toolPath">
      <span>{path.slice(0, offset)}</span>
      {path.slice(offset)}
    </span>
  )
}

/** File reads use the original tool snapshot. The link opens the current editor. */
export function ReadCard({ source, file }: { source: string; file: OpenFile }) {
  const path = paths[0]
  return (
    <div className="toolCard">
      <div className="toolBar">
        <button className="pathLink" onClick={() => file(path)} title="打开当前文件">
          <FileText size={13} />
          <PathLabel path={path} />
          <ArrowUpRight size={12} />
        </button>
        <span className="spacer" />
        <CopyText label="复制文件内容" text={source} />
      </div>
      <div className="toolCode" role="region" aria-label="文件读取结果" tabIndex={0}>
        {source.split('\n').map((line, i) => (
          <div className="toolLine" key={i}>
            <span>{i + 1}</span>
            <code>
              <Syntax text={line} />
            </code>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Derive the search hits and line numbers from the same pre-edit snapshot. */
export function SearchCard({ source, file }: { source: string; file: OpenFile }) {
  const path = paths[1],
    query = 'new Cache'
  const matches = source
    .split('\n')
    .flatMap((line, i) => (line.includes(query) ? [{ line, num: i + 1 }] : []))
  return (
    <div className="toolCard">
      <div className="toolBar">
        <Search size={13} />
        <code>rg "new Cache" src</code>
        <span className="spacer" />
        <small>{matches.length} 处匹配</small>
        <CopyText
          label="复制搜索结果"
          text={matches.map((m) => path + ':' + m.num + ' ' + m.line).join('\n')}
        />
      </div>
      {matches.map(({ line, num }) => {
        const [start, end] = line.split(query)
        return (
          <button className="hit" key={num} onClick={() => file(path)} title={'打开 ' + path}>
            <span>
              <PathLabel path={path} />
              <ArrowUpRight size={12} />
            </span>
            <span className="toolLine">
              <span>{num}</span>
              <code>
                {start}
                <mark>{query}</mark>
                {end}
              </code>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Compact inline diffs reveal one file initially, with direct access to full review. */
export function EditCard({ n, file, review }: { n: Turn } & Pick<Props, 'file' | 'review'>) {
  const [expanded, toggle] = useState([paths[0]])
  const files = changes(n.review!.base, n.review!.result)
  return (
    <div className="toolCard">
      {files.map((f) => {
        const open = expanded.includes(f.path)
        return (
          <div key={f.path} className="inlineFile">
            <div className="toolBar">
              <button
                aria-expanded={open}
                onClick={() =>
                  toggle(open ? expanded.filter((p) => p !== f.path) : [...expanded, f.path])
                }
              >
                <ChevronRight size={13} className={open ? 'down' : ''} />
                <PathLabel path={f.path} />
              </button>
              <span className="spacer" />
              <Stats files={[f]} />
              <Icon
                icon={ArrowUpRight}
                size={14}
                label={'打开 ' + f.path}
                onClick={() => file(f.path)}
              />
            </div>
            {open && (
              <div
                className="toolCode patchPreview"
                role="region"
                aria-label={f.path + ' 的差异'}
                tabIndex={0}
              >
                {f.rows.map((r, i) => (
                  <div className={'toolLine ' + r.kind} key={i}>
                    <span>{r.line ?? r.old}</span>
                    <i>{r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : ' '}</i>
                    <code>
                      <Syntax text={r.text} />
                    </code>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
      <button className="reviewLink" onClick={() => review(n.id)}>
        <FileDiff size={13} />
        查看本轮变更
      </button>
    </div>
  )
}

/** A command and its output share a single selectable surface. */
export function CommandCard({
  command,
  status,
  children,
  copy,
}: {
  command: string
  status?: string
  children?: ReactNode
  copy?: string
}) {
  return (
    <div className="toolCard commandCard">
      <div className="toolBar">
        <span className="dollar" aria-hidden>
          $
        </span>
        <code>{command}</code>
        <span className="spacer" />
        {status && <small>{status}</small>}
        <CopyText text={command} label="复制命令" />
      </div>
      {children && (
        <div className="commandOutput" role="region" aria-label="命令输出">
          {copy && <CopyText text={copy} label="复制输出" />}
          {children}
        </div>
      )}
    </div>
  )
}

/** Incremental output for the offline test run. Stopped runs never report success. */
export function TestCard({ n }: { n: Turn }) {
  const live = !n.review && !n.reply && !n.stop
  const stopped = !!n.stop && !n.reply
  const ticks = n.testTicks ?? testRunTicks
  const lines = n.review
    ? ['✓ src/lib/cache.test.ts  (2 tests)', '✓ src/api/router.test.ts  (10 tests)']
    : ['✓  缓存读写', '✓  过期边界']
  const output = lines.slice(
    0,
    Number(ticks >= testRunTicks / 3) + Number(ticks >= (2 * testRunTicks) / 3),
  )
  const result = live ? '运行中…' : stopped ? '已停止' : 'Tests  12 passed (12)'
  return (
    <CommandCard
      command="pnpm test"
      status={live ? '运行中' : stopped ? '已停止' : '退出码 0'}
      copy={[...output, result].join('\n')}
    >
      {output.map((line) => (
        <div key={line}>
          <span className="testPass">✓</span>
          {line.slice(1)}
        </div>
      ))}
      <div className="testResult">
        {live && <SquareTerminal size={13} />} {result}
      </div>
    </CommandCard>
  )
}
