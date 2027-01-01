import { useState } from 'react'
import { ChevronRight, Eye, FilePenLine, Search, SquareTerminal } from 'lucide-react'
import { paths } from './data.ts'
import { testRunTicks, tickMs, type Turn } from './session.ts'
import type { Props } from './Chat'
import { ReadCard, SearchCard, EditCard, TestCard } from './ToolCards'

type WorkProps = { n: Turn } & Pick<Props, 'file' | 'review'>
const entries = {
  read: { icon: Eye, label: '读取文件', detail: 'cache.ts' },
  search: { icon: Search, label: '搜索代码', detail: 'new Cache' },
  edit: { icon: FilePenLine, label: '编辑文件', detail: '3 个文件' },
  test: { icon: SquareTerminal, label: '运行测试', detail: 'pnpm test' },
}
type Kind = keyof typeof entries

/** Only mount heavy file and diff content when its disclosure is open. */
function ToolBody({ kind, n, file, review }: WorkProps & { kind: Kind }) {
  switch (kind) {
    case 'read':
      return <ReadCard source={n.review!.base[paths[0]]} file={file} />
    case 'search':
      return <SearchCard source={n.review!.base[paths[1]]} file={file} />
    case 'edit':
      return <EditCard n={n} file={file} review={review} />
    case 'test':
      return <TestCard n={n} />
  }
}

/** Preserve the reader's expanded tools while the outer group is folded. */
export function WorkLog(props: WorkProps) {
  const { n } = props
  const [open, toggle] = useState(false)
  const [expanded, setExpanded] = useState<Kind[]>(n.review ? [] : ['test'])
  const live = n.testTicks !== undefined && !n.reply && !n.stop
  const stopped = !!n.stop && !n.reply
  const items: Kind[] = n.review ? ['read', 'search', 'edit', 'test'] : ['test']
  const title = n.review
    ? '用时 28 秒'
    : live
      ? '正在运行 pnpm test'
      : stopped
        ? '测试已停止'
        : '用时 ' + ((testRunTicks * tickMs) / 1000).toFixed(1) + ' 秒'
  return (
    <div className="workLog">
      <button
        className="workTitle"
        aria-expanded={open}
        onClick={() => toggle(!open)}
        title={'Pi · ' + n.model}
      >
        {live && <span className="liveDot" />}
        {title}
        <ChevronRight className={open ? 'down' : ''} size={13} />
      </button>
      {open && (
        <div className="workSteps">
          {n.review && <p>我先检查缓存实现和调用位置，再补上过期逻辑和测试。</p>}
          {items.map((kind) => {
            const { icon: Glyph, label, detail } = entries[kind]
            const shown = expanded.includes(kind)
            return (
              <div key={kind} className="workEntry">
                <div className="activityRow">
                  <Glyph size={14} />
                  <button
                    className="activityTitle"
                    aria-expanded={shown}
                    onClick={() =>
                      setExpanded(shown ? expanded.filter((k) => k !== kind) : [...expanded, kind])
                    }
                  >
                    {label}
                    <span>{detail}</span>
                  </button>
                  <ChevronRight className={'arr ' + (shown ? 'down' : '')} size={12} />
                </div>
                {shown && <ToolBody {...props} kind={kind} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
