import { useEffect, useMemo, useRef, useState } from 'react'
import { PinIcon } from './Glyphs'
import { StatePlaceholder } from './StatePlaceholder'
import { sharedElementName } from '../lib/shared-element'

export interface NoteListRow {
  id: string
  text: string
  time: string
  tag?: string
  pinned: boolean
  snippet?: string
}

interface NoteListProps {
  rows: NoteListRow[]
  loading: boolean
  mode: 'browse' | 'search'
  endLabel?: string
  resetKey?: string
  emptyLabel?: string
  pinningId?: string | null
  onOpen: (row: NoteListRow, source: HTMLElement | null) => void
  onTogglePin: (row: NoteListRow) => void
  registerTitle: (id: string, node: HTMLElement | null) => void
  returningNoteId?: string | null
}

export const ROW_HEIGHT = 68
const OVERSCAN = 6

export interface WindowRange {
  start: number
  end: number
  offset: number
  totalHeight: number
}

export function computeWindow(
  scrollTop: number,
  viewportHeight: number,
  count: number,
  rowHeight = ROW_HEIGHT,
  overscan = OVERSCAN
): WindowRange {
  const totalHeight = count * rowHeight
  if (count === 0) return { start: 0, end: 0, offset: 0, totalHeight: 0 }

  const visible = Math.ceil(viewportHeight / rowHeight)
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const end = Math.min(count, start + visible + overscan * 2)
  return { start, end, offset: start * rowHeight, totalHeight }
}

function highlight(text: string, snippet?: string): string {
  return snippet && snippet.length > 0 ? snippet : text
}

export function NoteList({
  rows,
  loading,
  mode,
  endLabel,
  resetKey,
  emptyLabel,
  pinningId,
  onOpen,
  onTogglePin,
  registerTitle,
  returningNoteId
}: NoteListProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(420)

  // 换搜索词或切回浏览时必须回到顶部：列表被空态替换过，旧偏移会让首屏整片留白。
  // biome-ignore lint/correctness/useExhaustiveDependencies: resetKey 只是触发器，作用是把列表滚回顶部
  useEffect(() => {
    const node = viewportRef.current
    if (!node) return
    node.scrollTop = 0
    setScrollTop(0)
  }, [resetKey])

  useEffect(() => {
    const node = viewportRef.current
    if (!node) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setHeight(entry.contentRect.height)
    })
    observer.observe(node)
    setHeight(node.clientHeight)
    return () => observer.disconnect()
  }, [])

  const count = rows.length + (endLabel ? 1 : 0)
  const range = useMemo(() => computeWindow(scrollTop, height, count), [scrollTop, height, count])
  const slice = rows.slice(range.start, Math.min(range.end, rows.length))
  const showEnd = Boolean(endLabel) && range.end > rows.length

  if (rows.length === 0 && loading) {
    return <StatePlaceholder kind="loading" rows={3} />
  }

  if (rows.length === 0) {
    return (
      <div className="w1-nvempty">
        {mode === 'search'
          ? '没有匹配的笔记。换个关键词试试。'
          : (emptyLabel ?? '还没有笔记。按 ^N 记下第一条。')}
      </div>
    )
  }

  return (
    <div
      ref={viewportRef}
      className="w1-nvlist"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      role="list"
      aria-label="笔记列表"
    >
      <div className="w1-nvspacer" style={{ height: range.totalHeight }}>
        <div style={{ transform: `translateY(${range.offset}px)` }}>
          {slice.map((row, index) => (
            <article
              className="w1-nvrow"
              role="listitem"
              key={row.id}
              data-index={range.start + index}
            >
              <button
                className="w1-nvrowbtn"
                data-note-id={row.id}
                type="button"
                onClick={(event) =>
                  onOpen(row, event.currentTarget.querySelector<HTMLElement>('.w1-nvtext'))
                }
                aria-label={`打开笔记：${row.text.slice(0, 40)}`}
              >
                <span className="w1-nvrowtop">
                  {row.pinned ? <span className="w1-nvpin">置顶</span> : null}
                  {row.tag ? <span className="w1-nvtag">{row.tag}</span> : null}
                  <time>{row.time}</time>
                </span>
                <p
                  ref={(node) => registerTitle(row.id, node)}
                  className="w1-nvtext"
                  style={{
                    viewTransitionName:
                      returningNoteId === row.id ? sharedElementName('note', row.id) : undefined
                  }}
                >
                  {highlight(row.text, row.snippet)}
                </p>
              </button>
              <button
                className={`w1-nvrowpin${row.pinned ? ' on' : ''}`}
                type="button"
                aria-label={row.pinned ? '取消置顶' : '置顶笔记'}
                aria-pressed={row.pinned}
                title={row.pinned ? '取消置顶' : '置顶'}
                disabled={pinningId != null}
                onClick={() => onTogglePin(row)}
              >
                <PinIcon width={12} height={12} />
              </button>
            </article>
          ))}
          {showEnd ? (
            <div className="w1-nvend" aria-hidden="true">
              <span>{endLabel}</span>
            </div>
          ) : null}
        </div>
      </div>
      {loading ? <div className="w1-nvloading">载入中…</div> : null}
    </div>
  )
}

export function NoteListFooter({
  loading,
  visible,
  total,
  onMore
}: {
  loading: boolean
  visible: number
  total: number
  onMore: () => void
}) {
  if (visible >= total) return null
  return (
    <button className="w1-nvmore" type="button" disabled={loading} onClick={onMore}>
      {loading ? '载入中…' : `载入更多（剩余 ${total - visible}）`}
    </button>
  )
}
