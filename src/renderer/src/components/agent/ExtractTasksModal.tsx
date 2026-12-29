import { useEffect, useRef, useState } from 'react'
import { m } from 'motion/react'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import type { ExtractedTaskItem } from '../../lib/extract-tasks'
import { createOnceGuard, shouldRestoreDialogFocus } from '../../lib/dialog-guards'

interface ExtractTaskRow extends ExtractedTaskItem {
  selected: boolean
  title: string
}

const PRIORITY_TEXT: Record<number, string> = { 1: '高优', 2: '中优', 3: '低优' }

interface ExtractTasksModalProps {
  items: ExtractedTaskItem[]
  onCreate: (drafts: ExtractedTaskItem['draft'][]) => void
  onClose: () => void
}

export function ExtractTasksModal({ items, onCreate, onClose }: ExtractTasksModalProps) {
  const [rows, setRows] = useState<ExtractTaskRow[]>(() =>
    items.map((item) => ({ ...item, selected: true, title: item.draft.title }))
  )
  const boxRef = useRef<HTMLDivElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const submitGuardRef = useRef(createOnceGuard())
  const [submitted, setSubmitted] = useState(false)
  const reduceMotion = motionDisabled()

  useEffect(() => {
    restoreRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const first = boxRef.current?.querySelector<HTMLInputElement>(
      'input[type="checkbox"]:not(:disabled)'
    )
    ;(first ?? boxRef.current)?.focus()
    return () => {
      // 退出动画期间用户可能已打开别的弹层或把焦点交给别处：不无条件抢回焦点。
      if (shouldRestoreDialogFocus(document.activeElement, boxRef.current, document.body)) {
        restoreRef.current?.focus()
      }
    }
  }, [])

  const selectedCount = rows.filter((row) => row.selected && row.title.trim()).length
  const allSelected = rows.every((row) => row.selected)

  const updateRow = (key: string, patch: Partial<ExtractTaskRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const submit = () => {
    const drafts = rows
      .filter((row) => row.selected && row.title.trim())
      .map((row) => ({ ...row.draft, title: row.title.trim() }))
    if (drafts.length === 0) return
    submitGuardRef.current.tryRun(() => {
      setSubmitted(true)
      onCreate(drafts)
      onClose()
    })
  }

  return (
    <m.div
      className="w1-modalbackdrop w1-extractbackdrop"
      role="presentation"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: DURATION.modalBackdrop }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <m.div
        ref={boxRef}
        className="w1-extractsheet"
        role="dialog"
        aria-modal="true"
        aria-label="从回复批量建任务"
        tabIndex={-1}
        initial={reduceMotion ? false : { opacity: 0, transform: 'translateY(12px)' }}
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        exit={{ opacity: 0, transform: 'translateY(8px)' }}
        transition={{ duration: DURATION.modal, ease: EASE_OUT }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key === 'Tab') {
            const focusables = Array.from(
              boxRef.current?.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
              ) ?? []
            ).filter((el) => el.getClientRects().length > 0)
            if (focusables.length === 0) return
            const first = focusables[0]
            const last = focusables[focusables.length - 1]
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault()
              last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault()
              first.focus()
            }
          }
        }}
      >
        <header className="w1-extracthead">
          <div>
            <b>
              <em>//</em>从回复建任务
            </b>
            <span>已识别 {rows.length} 条待办 · 已自动解析日期 / 时间 / 优先级 / 清单</span>
          </div>
          <button type="button" className="w1-modalx" aria-label="关闭批量建任务" onClick={onClose}>
            ×
          </button>
        </header>

        <div className="w1-extracttoolbar">
          <button
            type="button"
            className="w1-pb"
            onClick={() =>
              setRows((current) => {
                const nextValue = !current.every((row) => row.selected)
                return current.map((row) => ({ ...row, selected: nextValue }))
              })
            }
          >
            {allSelected ? '全不选' : '全选'}
          </button>
          <span>已勾选 {selectedCount} 项</span>
        </div>

        <ul className="w1-extractlist" aria-label="待创建任务清单">
          {rows.map((row, index) => {
            const tags: string[] = []
            if (row.draft.dueDate) tags.push(row.draft.dueDate)
            if (row.draft.time) tags.push(row.draft.time)
            if (row.draft.priority) tags.push(PRIORITY_TEXT[row.draft.priority] ?? '')
            if (row.draft.list) tags.push(`#${row.draft.list}`)
            return (
              <li key={row.key} className={`w1-extractrow${row.selected ? '' : ' off'}`}>
                <input
                  type="checkbox"
                  checked={row.selected}
                  aria-label={`选择第 ${index + 1} 条任务`}
                  onChange={(event) => updateRow(row.key, { selected: event.target.checked })}
                />
                <div className="w1-extractbody">
                  <input
                    type="text"
                    value={row.title}
                    aria-label={`任务标题 ${index + 1}`}
                    onChange={(event) => updateRow(row.key, { title: event.target.value })}
                  />
                  {tags.length > 0 ? (
                    <div className="w1-extracttags">
                      {tags.map((tag) => (
                        <span key={tag} className="w1-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>

        <footer className="w1-extractfoot">
          <button type="button" className="w1-pb" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="w1-pb pri w1-extractsubmit"
            disabled={selectedCount === 0 || submitted}
            onClick={submit}
          >
            创建所选（{selectedCount}）
          </button>
        </footer>
      </m.div>
    </m.div>
  )
}
