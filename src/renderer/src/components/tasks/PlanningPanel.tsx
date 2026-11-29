import { useEffect, useRef, useState } from 'react'
import { LayoutGroup, m } from 'motion/react'
import { dayCapacity, formatMinutes } from '../../lib/capacity'
import { DURATION, EASE_OUT, directionContentVariants, motionDisabled } from '../../lib/motion'
import type { Task } from '../../types'
import { SpringLayout } from '../motion/SpringLayout'
import { CapacityBar } from './CapacityBar'
import { focusPlanningTask } from '../../lib/planning-focus'
import { nextTabbable } from '../../lib/focus-trap'

interface PlanningPanelProps {
  tasks: Task[]
  today: string
  nowMinutes: number
  onPlan: (taskId: string) => void
  onUnplan: (taskId: string) => void
  onClose: () => void
}

export function PlanningPanel({
  tasks,
  today,
  nowMinutes,
  onPlan,
  onUnplan,
  onClose
}: PlanningPanelProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [pendingFocusTaskId, setPendingFocusTaskId] = useState<string | null>(null)
  const capacity = dayCapacity(tasks, today, nowMinutes)
  const reduceMotion = motionDisabled()
  const backdropVariants = directionContentVariants(0)
  const planned = tasks.filter((task) => !task.done && task.plannedFor === today)
  const unplanned = tasks.filter((task) => !task.done && task.plannedFor !== today).slice(0, 40)

  useEffect(() => {
    const backdrop = boxRef.current?.parentElement
    if (!backdrop) return
    const restored: { element: HTMLElement; inert: boolean }[] = []
    let current: HTMLElement | null = backdrop
    while (current && current !== document.body) {
      const parent: HTMLElement | null = current.parentElement
      if (!parent) break
      for (const sibling of Array.from(parent.children)) {
        if (sibling === current || !(sibling instanceof HTMLElement)) continue
        if (sibling.closest('[role="dialog"][aria-modal="true"]')) continue
        restored.push({ element: sibling, inert: sibling.inert })
        sibling.inert = true
      }
      current = parent
    }
    return () => {
      for (const { element, inert } of restored) element.inert = inert
    }
  }, [])

  useEffect(() => {
    const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus()
    return () => restore?.focus()
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 跨列后 tasks 更新触发目标焦点恢复
  useEffect(() => {
    if (!pendingFocusTaskId) return
    const frame = requestAnimationFrame(() => {
      if (focusPlanningTask(boxRef.current, pendingFocusTaskId)) {
        setPendingFocusTaskId(null)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [pendingFocusTaskId, tasks])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (event.isComposing || event.keyCode === 229) return
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <m.div
      className="w1-modalbackdrop"
      role="presentation"
      variants={backdropVariants}
      initial={reduceMotion ? false : 'initial'}
      animate="animate"
      exit={reduceMotion ? undefined : 'exit'}
      transition={{ duration: DURATION.modalBackdrop, ease: EASE_OUT }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <m.div
        ref={boxRef}
        className="w1-modal w1-plan"
        role="dialog"
        aria-modal="true"
        aria-label="计划今天"
        tabIndex={-1}
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? undefined : { opacity: 0, y: 8 }}
        transition={{ duration: DURATION.view, ease: EASE_OUT }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const nodes = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
            )
          ).filter((node) => !node.closest('[inert]'))
          const target = nextTabbable(nodes, document.activeElement, event.shiftKey)
          if (target) {
            event.preventDefault()
            target.focus()
          }
        }}
      >
        <div className="w1-modalhead">
          <span className="w1-eyebrow">// 计划今天</span>
          <button
            ref={closeRef}
            className="w1-modalx"
            type="button"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <CapacityBar capacity={capacity} />

        <LayoutGroup>
          <div className="w1-plancols">
            <section className="w1-plancol" aria-label="未安排">
              <header>
                <span>未安排</span>
                <b>{unplanned.length}</b>
              </header>
              <div className="w1-planlist">
                {unplanned.length === 0 ? (
                  <p className="w1-planempty">收件箱清空了。</p>
                ) : (
                  unplanned.map((task) => (
                    <SpringLayout
                      key={task.id}
                      layoutId={`planning-task-${task.id}`}
                      data-task-id={task.id}
                      className="w1-planrowitem"
                    >
                      <button
                        type="button"
                        className="w1-planrow"
                        data-task-id={task.id}
                        onClick={() => {
                          setPendingFocusTaskId(task.id)
                          onPlan(task.id)
                        }}
                      >
                        <span className="w1-planrowtitle">{task.title}</span>
                        <span className="w1-planmeta">
                          {task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '未估时'}
                        </span>
                      </button>
                    </SpringLayout>
                  ))
                )}
              </div>
            </section>

            <section className="w1-plancol" aria-label="今天已计划">
              <header>
                <span>今天</span>
                <b>{planned.length}</b>
              </header>
              <div className="w1-planlist">
                {planned.length === 0 ? (
                  <p className="w1-planempty">还没挑今天要做的事。</p>
                ) : (
                  planned.map((task) => (
                    <SpringLayout
                      key={task.id}
                      layoutId={`planning-task-${task.id}`}
                      data-task-id={task.id}
                      className="w1-planrowitem"
                    >
                      <button
                        type="button"
                        className="w1-planrow on"
                        data-task-id={task.id}
                        onClick={() => {
                          setPendingFocusTaskId(task.id)
                          onUnplan(task.id)
                        }}
                      >
                        <span className="w1-planrowtitle">{task.title}</span>
                        <span className="w1-planmeta">
                          {task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '未估时'}
                        </span>
                      </button>
                    </SpringLayout>
                  ))
                )}
              </div>
            </section>
          </div>
        </LayoutGroup>

        <div className="w1-planfoot">
          <span>点左侧加入今天，点右侧移出 · 时长在任务详情里设置</span>
          <button className="w1-pb pri" type="button" onClick={onClose}>
            完成
          </button>
        </div>
      </m.div>
    </m.div>
  )
}
