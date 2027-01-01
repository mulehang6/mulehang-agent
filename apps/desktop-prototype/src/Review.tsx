import { useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Columns2,
  FileCode2,
  Files,
  GitCompareArrows,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
  Save,
  X,
  FolderOpen,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react'
import { Icon, Pick, Stats, FileName, type Panel } from './ui'
import { alignRows, changes, history, type Session, type Row } from './session.ts'
import { type Files as FileMap } from './data.ts'

import { Syntax } from './Syntax'

type Props = {
  session: Session
  panel: Panel
  setPanel: (panel: Panel) => void
  path: string
  openFile: (p: string) => void
  base: FileMap
  disk: FileMap
  updateDisk: (p: string, v: string) => void
  note: (s: string) => void
  notify: (s: string) => void
  edits: Record<string, { text: string; base: string }>
  edit: (p: string, text?: string) => void
  turn: string
  setTurn: (id: string) => void
}
type Target = { path: string; row: Row }
export function Review({
  session,
  panel,
  setPanel,
  path,
  openFile,
  base,
  disk,
  updateDisk,
  note,
  notify,
  edits,
  edit,
  turn,
  setTurn,
}: Props) {
  const turns = history(session)
  const [folded, fold] = useState<string[]>([])
  const [comment, setComment] = useState<Target>()
  const [body, setBody] = useState('')
  const [split, setSplit] = useState(false)
  const snapshot = turns.find((n) => n.id === turn)?.review
  const files = snapshot ? changes(snapshot.base, snapshot.result) : changes(base, disk)
  const draft = edits[path]
  const conflict = !!draft && draft.base !== disk[path]
  const [showFiles, toggleFiles] = useState(true)
  const save = () => {
    if (draft && !conflict) {
      updateDisk(path, draft.text)
      edit(path)
      notify('已保存到模拟工作区')
    }
  }
  const source = snapshot ? '第 ' + (turns.findIndex((n) => n.id === turn) + 1) + ' 轮' : '工作区'
  function sendNote() {
    if (!body.trim() || !comment) return
    const r = comment.row
    note(
      '[审查意见 · ' +
        source +
        ' · ' +
        comment.path +
        ':' +
        (r.line ?? '原 ' + r.old) +
        ']\n> ' +
        r.text.trim() +
        '\n' +
        body.trim(),
    )
    setComment(undefined)
    setBody('')
  }
  function choose(p: string, r: Row) {
    if (comment?.path !== p || comment.row.line !== r.line || comment.row.old !== r.old) setBody('')
    setComment({ path: p, row: r })
  }
  return (
    <aside className="review">
      <div className="reviewTabs">
        <button aria-pressed={panel === 'files'} onClick={() => setPanel('files')}>
          <Files size={15} />
          文件
        </button>
        <button aria-pressed={panel === 'diff'} onClick={() => setPanel('diff')}>
          <GitCompareArrows size={16} />
          变更 <span className="count">{files.length}</span>
        </button>
        <span className="spacer" />
        <Icon icon={X} label="关闭右侧面板" onClick={() => setPanel(null)} />
      </div>
      {panel === 'files' ? (
        <>
          <div className="filelist">
            <button onClick={() => toggleFiles(!showFiles)}>
              <ChevronRight className={showFiles ? 'down' : ''} size={14} />
              <FolderOpen size={15} />
              工作区文件
            </button>
            {showFiles &&
              Object.keys(disk).map((p) => (
                <button className={p === path ? 'selected' : ''} key={p} onClick={() => openFile(p)}>
                  <FileName path={p} />
                  <small>{p.slice(0, p.lastIndexOf('/'))}</small>
                  {edits[p] && '●'}
                </button>
              ))}
          </div>
          <div className="fileTools">
            <span>{path}</span>
            <span className="spacer" />
            <Icon icon={Save} label="保存文件 (Ctrl+S)" disabled={!draft || conflict} onClick={save} />
            <Icon
              icon={ArrowUpRight}
              label="在外部编辑器中打开"
              onClick={() => notify('模拟跳转到外部编辑器 · ' + path)}
            />
            <Pick
              label="文件操作"
              align="end"
              items={[
                {
                  label: '模拟外部修改',
                  action: () => {
                    updateDisk(path, disk[path] + '\n// 外部编辑')
                    notify('模拟磁盘版本已更新')
                  },
                },
                { label: '重新加载磁盘版本', action: () => edit(path) },
              ]}
            >
              <MoreHorizontal size={17} />
            </Pick>
          </div>
          {conflict && (
            <div className="conflict">
              文件已被外部修改。你的草稿仍保留在此处。
              <div>
                <button onClick={() => edit(path)}>重新加载</button>
                <button
                  onClick={() => {
                    updateDisk(path, draft.text)
                    edit(path)
                  }}
                >
                  用草稿覆盖
                </button>
              </div>
            </div>
          )}
          <textarea
            spellCheck={false}
            className="editor"
            maxLength={20000}
            aria-label="编辑文件"
            value={draft?.text ?? disk[path]}
            onChange={(e) => edit(path, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 's' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                save()
              }
            }}
          />
          <div className="editorStatus">
            {draft ? '● 未保存' : '已保存'} <span className="spacer" />
            UTF-8　 LF
          </div>
        </>
      ) : (
        <>
          <div className="reviewTools">
            <Pick
              label="选择变更范围"
              items={[
                ...turns.flatMap((n, i) =>
                  n.review
                    ? [
                        {
                          label: '第 ' + (i + 1) + ' 轮变更',
                          checked: turn === n.id,
                          action: () => {
                            setTurn(n.id)
                            setComment(undefined)
                          },
                        },
                      ]
                    : [],
                ),
                {
                  label: '工作区变更',
                  checked: !snapshot,
                  action: () => {
                    setTurn('')
                    setComment(undefined)
                  },
                },
              ]}
            >
              {source}变更 <ChevronDown size={13} />
            </Pick>
            <Stats files={files} />
            <span className="spacer" />
            {files.length > 0 && (
              <>
                <Icon
                  icon={Columns2}
                  label={split ? '切换统一视图' : '切换并排视图'}
                  aria-pressed={split}
                  onClick={() => setSplit(!split)}
                />
                <Icon
                  icon={folded.length ? ChevronsUpDown : ChevronsDownUp}
                  label={folded.length ? '全部展开' : '全部折叠'}
                  onClick={() => fold(folded.length ? [] : files.map((f) => f.path))}
                />
              </>
            )}
          </div>
          <div className="diffscroll">
            {!files.length && (
              <div className="empty">
                <Check size={22} />
                <strong>工作区没有变更</strong>
                <button onClick={() => setPanel('files')}>浏览文件</button>
              </div>
            )}
            {files.map((f) => {
              const closed = folded.includes(f.path)
              const selected = comment?.path === f.path ? comment.row : undefined
              const renderRow = (r: Row, i: number) => (
                <div
                  key={i}
                  className={
                    'codeLine ' +
                    r.kind +
                    (selected && r.line === selected.line && r.old === selected.old
                      ? ' highlighted'
                      : '')
                  }
                  onClick={() => {
                    if (!window.getSelection()?.toString()) choose(f.path, r)
                  }}
                >
                  <button
                    className="plus"
                    aria-label={'评论 ' + f.path + ' 第 ' + (r.line ?? r.old) + ' 行'}
                    onClick={(e) => {
                      e.stopPropagation()
                      choose(f.path, r)
                    }}
                  >
                    <Plus size={12} />
                  </button>
                  {!split && <span>{r.old}</span>}
                  <span>{split ? (r.line ?? r.old) : r.line}</span>
                  <i>{r.kind === 'same' ? ' ' : r.kind === 'del' ? '−' : '+'}</i>
                  <code>
                    <Syntax text={r.text} />
                  </code>
                </div>
              )
              return (
                <section key={f.path} className="diffFile">
                  <div className="diffHead">
                    <button
                      onClick={() =>
                        fold(closed ? folded.filter((x) => x !== f.path) : [...folded, f.path])
                      }
                      aria-expanded={!closed}
                    >
                      <ChevronRight size={14} className={!closed ? 'down' : ''} />
                      <FileName path={f.path} />
                      <small>{f.path.slice(0, f.path.lastIndexOf('/'))}</small>
                    </button>
                    <Stats files={[f]} />
                    <Icon
                      icon={FileCode2}
                      size={14}
                      label={'编辑 ' + f.path}
                      onClick={() => openFile(f.path)}
                    />
                  </div>
                  {!closed &&
                    (split ? (
                      <div className="split">
                        {[0, 1].map((side) => (
                          <div className="code" key={side}>
                            {alignRows(f.rows).map((pair, i) => {
                              const r = pair[side]
                              return r ? (
                                renderRow(
                                  side === 0 && r.kind === 'same' ? { ...r, line: undefined } : r,
                                  i,
                                )
                              ) : (
                                <div key={i} className="blankCode" />
                              )
                            })}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="code">{f.rows.map(renderRow)}</div>
                    ))}
                </section>
              )
            })}
          </div>
          {comment ? (
            <div className="note">
              <div>
                <MessageSquarePlus size={15} />
                {comment.path} · 第 {comment.row.line ?? comment.row.old} 行<span className="spacer" />
                <Icon label="取消评论" icon={X} onClick={() => setComment(undefined)} />
              </div>
              <textarea
                autoFocus
                placeholder="写下审查意见…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    setComment(undefined)
                  }
                  if (e.key === 'Enter' && e.ctrlKey) sendNote()
                }}
              />
              <button className="primary" disabled={!body.trim()} onClick={sendNote}>
                添加到对话
              </button>
            </div>
          ) : (
            !!files.length && (
              <footer className="diffTip">
                <MessageSquarePlus size={14} />
                点击代码行添加审查意见
              </footer>
            )
          )}
        </>
      )}
    </aside>
  )
}
