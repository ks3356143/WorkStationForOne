import { AnimatePresence, m, type TargetAndTransition } from 'motion/react'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent
} from 'react'
import { DURATION, EASE_OUT, motionDisabled } from '../lib/motion'
import type { ToastEntry } from '../lib/toast-stack'

interface ToastStackProps {
  items: ToastEntry[]
  motionOff?: boolean
  onDismiss: (id: number) => void
  onAction: (id: number) => void
}

const STACK_GAP = 8
const COLLAPSED_OFFSET = 12
const DEFAULT_HEIGHT = 64

interface ToastCardProps {
  entry: ToastEntry
  index: number
  y: number
  scale: number
  expanded: boolean
  paused: boolean
  disabled: boolean
  onDismiss: (id: number) => void
  onAction: (id: number) => void
  onHeight: (id: number, height: number) => void
}

function ToastCard({
  entry,
  index,
  y,
  scale,
  expanded,
  paused,
  disabled,
  onDismiss,
  onAction,
  onHeight
}: ToastCardProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const remaining = useRef(entry.duration)

  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) return
    const measure = () => onHeight(entry.id, card.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(card)
    return () => observer.disconnect()
  }, [entry.id, onHeight])

  useEffect(() => {
    if (paused) return
    const started = performance.now()
    const timer = window.setTimeout(() => onDismiss(entry.id), Math.max(0, remaining.current))
    return () => {
      window.clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (performance.now() - started))
    }
  }, [entry.id, onDismiss, paused])

  const visible = expanded || index === 0
  const target: TargetAndTransition = {
    opacity: visible ? 1 : 0.96,
    y,
    scale
  }

  return (
    <m.div
      ref={cardRef}
      layout={!disabled}
      className="w1-toast"
      data-toast-id={entry.id}
      initial={disabled ? false : { opacity: 0, y: 18, scale: 0.98 }}
      animate={target}
      exit={disabled ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.98 }}
      transition={{
        duration: disabled ? 0 : DURATION.toast,
        ease: EASE_OUT,
        layout: { duration: disabled ? 0 : DURATION.toast, ease: EASE_OUT }
      }}
      style={
        {
          zIndex: 10 - index,
          '--toast-life': `${entry.duration}ms`
        } as CSSProperties
      }
    >
      <i aria-hidden="true" />
      <span className="w1-toasttext">{entry.text}</span>
      {entry.action ? (
        <button
          className="w1-toastact"
          type="button"
          onClick={() => onAction(entry.id)}
          aria-label={`${entry.action.label}：${entry.text}`}
        >
          {entry.action.label}
        </button>
      ) : null}
      <span
        className="w1-toastbar"
        style={{ animationPlayState: paused ? 'paused' : 'running' }}
        aria-hidden="true"
      />
    </m.div>
  )
}

export function ToastStack({ items, motionOff = false, onDismiss, onAction }: ToastStackProps) {
  const [hovered, setHovered] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [heights, setHeights] = useState<Record<number, number>>({})
  const [announcement, setAnnouncement] = useState({ text: '', sequence: 0 })
  const announced = useRef(new Set(items.map((item) => item.id)))
  const listId = useId()
  const disabled = motionOff || motionDisabled()
  const expanded = hovered || focusWithin || pinned

  useEffect(() => {
    const added = items.filter((item) => !announced.current.has(item.id))
    if (!added.length) return
    for (const item of added) announced.current.add(item.id)
    setAnnouncement((current) => ({
      text: added.map((item) => item.text).join('。'),
      sequence: current.sequence + 1
    }))
  }, [items])

  useEffect(() => {
    if (items.length) return
    setPinned(false)
    setHovered(false)
    setFocusWithin(false)
  }, [items.length])

  const handleHeight = useCallback((id: number, height: number) => {
    if (height <= 0) return
    setHeights((current) => (current[id] === height ? current : { ...current, [id]: height }))
  }, [])

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) setFocusWithin(false)
  }

  let expandedHeight = 0
  let offset = 0
  const positions = items.map((entry, index) => {
    const height = heights[entry.id] ?? DEFAULT_HEIGHT
    expandedHeight += height + (index > 0 ? STACK_GAP : 0)
    const position = {
      y: expanded ? -offset : -index * COLLAPSED_OFFSET,
      scale: expanded ? 1 : 1 - index * 0.035
    }
    offset += height + STACK_GAP
    return position
  })
  const firstHeight = heights[items[0]?.id ?? -1] ?? DEFAULT_HEIGHT
  const height = expanded
    ? expandedHeight
    : firstHeight + Math.max(0, items.length - 1) * COLLAPSED_OFFSET

  return (
    <div
      className={`w1-toaststack${items.length > 1 ? ' has-multiple' : ''}`}
      role="region"
      aria-label="通知"
      style={{ height: items.length ? height : 0 }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={handleBlur}
    >
      <div
        aria-live="polite"
        aria-atomic="true"
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          border: 0
        }}
      >
        <span key={announcement.sequence}>{announcement.text}</span>
      </div>
      <div id={listId} className="w1-toastlist">
        <AnimatePresence initial={!disabled}>
          {items.map((entry, index) => (
            <ToastCard
              key={entry.id}
              entry={entry}
              index={index}
              {...positions[index]}
              expanded={expanded}
              paused={expanded}
              disabled={disabled}
              onDismiss={onDismiss}
              onAction={onAction}
              onHeight={handleHeight}
            />
          ))}
        </AnimatePresence>
      </div>
      {items.length ? (
        <button
          className="w1-toastexpand"
          type="button"
          aria-label={expanded ? '收起通知' : '展开通知'}
          aria-expanded={expanded}
          aria-controls={listId}
          onPointerDown={(event) => {
            if (event.pointerType !== 'mouse') event.preventDefault()
          }}
          onClick={() => {
            setPinned((current) => !current)
            setFocusWithin(false)
          }}
        >
          <span aria-hidden="true">{expanded ? '−' : '+'}</span>
          <span className="w1-toastcount" aria-hidden="true">
            {items.length}
          </span>
        </button>
      ) : null}
    </div>
  )
}
