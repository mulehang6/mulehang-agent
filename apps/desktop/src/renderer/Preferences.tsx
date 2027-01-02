import { useEffect, useState } from 'react'
import { Palette, Database, Check, Moon, Sun, FolderTree, Clock3, Search, X } from 'lucide-react'
import type { Appearance, SettingsApi, SettingsInfo } from '@mulehang/contracts'
declare global {
  interface Window {
    preferences: SettingsApi
  }
}

/** A separate renderer receives only the preferences and non-secret Pi summaries. */
export function Preferences() {
  const [info, set] = useState<SettingsInfo>()
  const [busy, saving] = useState(false)
  const [resources, page] = useState(false)
  const [query, search] = useState('')
  const [error, warn] = useState('')
  useEffect(() => {
    document.title = 'Mulehang · 设置'
    void window.preferences
      .read()
      .then((info) => {
        set(info)
        page(info.showResources)
      })
      .catch(() => warn('读取设置失败'))
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (query) search('')
        else window.close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [query])
  async function update(patch: Partial<Appearance>) {
    if (!info || busy) return
    saving(true)
    warn('')
    try {
      set(await window.preferences.update({ ...info.appearance, ...patch }))
    } catch {
      warn('保存失败，请检查配置目录是否可写')
    } finally {
      saving(false)
    }
  }
  if (!info) return <div className="empty">{error}</div>
  const { group, compact, light } = info.appearance
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const general = matches('工作台 主题 外观 深色 浅色 会话排列 最近使用 按项目排列 紧凑布局')
  const models = matches('模型与资源 Pi CLI ' + info.models.join(' ') + ' ' + info.resources.join(' '))
  const showModels = (!general && models) || (resources && models)
  return (
    <div className={'preferences ' + (light ? 'light' : '')}>
      <nav>
        <h2>设置</h2>
        <label className="search">
          <Search />
          <input
            type="text"
            placeholder="搜索设置"
            aria-label="搜索设置"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button title="清空" onClick={() => search('')}>
              <X />
            </button>
          )}
        </label>
        {general && (
          <button aria-pressed={!showModels} onClick={() => page(false)}>
            <Palette />
            工作台
          </button>
        )}
        {models && (
          <button aria-pressed={showModels} onClick={() => page(true)}>
            <Database />
            模型与资源
          </button>
        )}
      </nav>
      <section>
        {!general && !models ? (
          <p>没有匹配的设置</p>
        ) : showModels ? (
          <>
            <h2>模型与资源</h2>
            <p>沿用 Pi CLI 的配置与凭据。</p>
            {info.title && <h3>{info.title}</h3>}
            {info.models.length > 0 ? (
              <div className="resource">
                {info.models.map((m) => (
                  <div key={m}>
                    {m}
                    {info.model === m && <Check />}
                  </div>
                ))}
              </div>
            ) : (
              <p>
                {info.resources.length
                  ? '当前没有可用模型，请检查 Pi 凭据。'
                  : '使用会话后，可在这里查看已载入的模型与工具。'}
              </p>
            )}
            {info.resources.length > 0 && (
              <div className="resource">
                {info.resources.map((s, i) => (
                  <div key={i}>{s}</div>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <h2>工作台</h2>
            <div className="pref-line">
              <div>
                <b>主题</b>
                <p>工作台与设置窗口的外观</p>
              </div>
              <div className="segments">
                {[false, true].map((day) => (
                  <button
                    key={String(day)}
                    aria-pressed={light === day}
                    disabled={busy}
                    onClick={() => update({ light: day })}
                  >
                    {day ? <Sun /> : <Moon />}
                    {day ? '浅色' : '深色'}
                  </button>
                ))}
              </div>
            </div>
            <div className="pref-line">
              <div>
                <b>会话排列</b>
                <p>侧栏中的会话顺序</p>
              </div>
              <div className="segments">
                <button disabled={busy} aria-pressed={!group} onClick={() => update({ group: false })}>
                  <Clock3 />
                  最近使用
                </button>
                <button disabled={busy} aria-pressed={group} onClick={() => update({ group: true })}>
                  <FolderTree />
                  按项目排列
                </button>
              </div>
            </div>
            <div className="pref-line">
              <div>
                <b>紧凑布局</b>
                <p>缩小会话卡片和消息之间的间距</p>
              </div>
              <button
                aria-label="紧凑布局"
                role="switch"
                aria-checked={compact}
                disabled={busy}
                onClick={() => update({ compact: !compact })}
              >
                <i />
              </button>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  )
}
