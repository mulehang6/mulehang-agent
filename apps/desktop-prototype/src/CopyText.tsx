import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Standalone file previews may not expose the async Clipboard API. */
export function CopyText({ text, label }: { text: string; label: string }) {
  const [result, set] = useState('')
  useEffect(() => {
    if (!result) return
    const id = setTimeout(() => set(''), 1600)
    return () => clearTimeout(id)
  }, [result])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const previous = document.activeElement
      const field = document.createElement('textarea')
      field.value = text
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
      document.body.append(field)
      field.select()
      try {
        if (!document.execCommand('copy')) throw new Error()
      } catch {
        set('请手动复制')
        return
      } finally {
        field.remove()
        if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
      }
    }
    set('已复制')
  }
  return (
    <button className="icon" onClick={copy} title={label} aria-label={label}>
      {result === '已复制' ? <Check size={14} /> : <Copy size={14} />}
      {result && <small role="status">{result}</small>}
    </button>
  )
}
