import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, m } from 'motion/react'
import { DURATION, EASE_OUT } from '../../lib/motion'
import { popoverGeometry, type PopoverGeometry } from '../../lib/pickers'

interface PopoverProps {
  anchor: HTMLElement | null
  open: boolean
  onClose: () => void
  label: string
  width: number
  /** Esc 关闭后要还回焦点的元素；默认用 anchor */
  focusTarget?: HTMLElement | null
  /** 可输入的 ComboSelect 已经有焦点，关闭时不要再 focus，避免重新打开 */
  restoreFocus?: boolean
  children: ReactNode
}

const GAP = 8
const EDGE = 12

/**
 * 挂在 `.w1` 根节点上的弹层：锚点下方优先，空间不足时按可用余量翻转；
 * 水平方向优先左对齐，右侧不足时改为右对齐，最终夹在视口内。
 * 视图层带 transform，直接 fixed 会被当作相对祖先定位，所以走 portal。
 */
export function Popover({
  anchor,
  open,
  onClose,
  label,
  width,
  focusTarget,
  restoreFocus = true,
  children
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState<PopoverGeometry | null>(null)
  const [host] = useState<HTMLElement | null>(() =>
    typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.w1')
  )

  const place = useCallback(() => {
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    const height = panelRef.current?.offsetHeight ?? 0
    setPosition(
      popoverGeometry({
        anchor: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
        width,
        height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        gap: GAP,
        edge: EDGE
      })
    )
  }, [anchor, width])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  // 内容异步变高（例如文件列表读取完成）时要重新定位，否则会压住锚点。
  useLayoutEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => place())
    observer.observe(panel)
    return () => observer.disconnect()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (panelRef.current?.contains(target) || anchor?.contains(target)) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        // Esc 属于最上层弹层：截断到本层，不要让外层表单同时收起
        event.stopImmediatePropagation()
        onClose()
        if (restoreFocus) (focusTarget ?? anchor)?.focus()
      }
    }
    const onReflow = () => place()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onReflow)
      window.removeEventListener('scroll', onReflow, true)
    }
  }, [anchor, onClose, open, place, focusTarget, restoreFocus])

  const panel = (
    <AnimatePresence>
      {open ? (
        <m.div
          ref={panelRef}
          className="w1-pop"
          role="dialog"
          aria-label={label}
          initial={{ opacity: 0, transform: 'scale(0.985)' }}
          animate={{ opacity: 1, transform: 'scale(1)' }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATION.reveal, ease: EASE_OUT }}
          style={{
            width,
            left: position?.left ?? 0,
            top: position?.top ?? 0,
            transformOrigin: position
              ? `${position.originX}px ${position.originY}px`
              : 'top center',
            visibility: position ? 'visible' : 'hidden'
          }}
        >
          {children}
        </m.div>
      ) : null}
    </AnimatePresence>
  )

  return host ? createPortal(panel, host) : panel
}
