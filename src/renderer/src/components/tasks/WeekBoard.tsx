import { useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import { LayoutGroup, m } from 'motion/react'
import type { Task } from '../../types'
import { addDaysKey } from '../../../../shared/date-key'
import { WEEKDAY_CN } from '../../lib/date'
import {
  clearDropZones,
  enterDropZone,
  isDropZoneRelated,
  leaveDropZone,
  TASK_DRAG_TYPE
} from '../../lib/dnd'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import { sharedElementName } from '../../lib/shared-element'
import {
  groupTasksByWeek,
  shiftWeek,
  startOfWeekKey,
  weekBacklog,
  weekDayKeys
} from '../../lib/week'

interface WeekBoardProps {
  tasks: Task[]
  today: string
  onOpen: (taskId: string, source: HTMLElement) => void
  onSchedule: (taskId: string, date: string, options?: { instant?: boolean }) => void
  returnTaskId?: string | null
  returnFocusTaskId?: string | null
  returnCursor?: string | null
  returnTransitionActive?: boolean
}

function weekdayOf(key: string): number {
  const [year, month, date] = key.split('-').map(Number)
  return new Date(year, month - 1, date).getDay()
}

export function WeekBoard({
  tasks,
  today,
  onOpen,
  onSchedule,
  returnTaskId = null,
  returnFocusTaskId = null,
  returnCursor = null,
  returnTransitionActive = false
}: WeekBoardProps) {
  const [start, setStart] = useState(() => startOfWeekKey(returnCursor ?? today))
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
  const [dragDate, setDragDate] = useState<string | null>(null)
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null)
  const [movedTaskId, setMovedTaskId] = useState<string | null>(null)
  const boardRef = useRef<HTMLElement>(null)
  const moveTimer = useRef<number | null>(null)
  const dragDepth = useRef(new Map<string, number>())
  const reduceMotion = motionDisabled()
  const groups = groupTasksByWeek(tasks, start)
  const backlog = weekBacklog(tasks)
  const days = weekDayKeys(start)
  const count = groups.reduce((total, group) => total + group.tasks.length, 0)
  const range = `${start.slice(5).replace('-', '.')} – ${days[6]?.slice(5).replace('-', '.')}`

  useEffect(() => {
    if (!returnCursor) return
    setStart(startOfWeekKey(returnCursor))
  }, [returnCursor])

  // 跨周移动或从详情返回时，重新挂载的是另一列里的按钮，渲染完成再把焦点还给同一任务。
  // biome-ignore lint/correctness/useExhaustiveDependencies: start/tasks 用于跨周或列表刷新后重新尝试聚焦
  useEffect(() => {
    const targetId = returnFocusTaskId ?? focusTaskId
    if (!targetId) return
    const target = boardRef.current?.querySelector<HTMLElement>(`[data-task-id="${targetId}"]`)
    if (!target) return
    target.focus()
    if (!returnFocusTaskId) setFocusTaskId(null)
  }, [returnFocusTaskId, focusTaskId, returnCursor, start, tasks])

  useEffect(
    () => () => {
      if (moveTimer.current) window.clearTimeout(moveTimer.current)
    },
    []
  )

  const flashMoved = (taskId: string) => {
    setMovedTaskId(taskId)
    if (moveTimer.current) window.clearTimeout(moveTimer.current)
    moveTimer.current = window.setTimeout(() => setMovedTaskId(null), 620)
  }

  const moveTask = (taskId: string, date: string, delta: number) => {
    const next = addDaysKey(date, delta)
    onSchedule(taskId, next, { instant: true })
    const nextStart = startOfWeekKey(next)
    if (nextStart !== start) setStart(nextStart)
    setFocusTaskId(taskId)
    flashMoved(taskId)
  }

  const scheduleBacklog = (taskId: string) => {
    onSchedule(taskId, days[0] ?? start, { instant: true })
    setFocusTaskId(taskId)
    flashMoved(taskId)
  }

  const clearDrag = () => {
    clearDropZones(dragDepth.current)
    setDraggedTaskId(null)
    setDragDate(null)
  }

  const dropProps = (date: string) => ({
    onDragEnter: (event: ReactDragEvent) => {
      if (!event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
      event.preventDefault()
      enterDropZone(dragDepth.current, date)
      setDragDate(date)
    },
    onDragOver: (event: ReactDragEvent) => {
      if (!event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      if (!dragDepth.current.has(date)) enterDropZone(dragDepth.current, date)
      setDragDate((current) => (current === date ? current : date))
    },
    onDragLeave: (event: ReactDragEvent) => {
      const { active } = leaveDropZone(
        dragDepth.current,
        date,
        isDropZoneRelated(event.currentTarget, event.relatedTarget)
      )
      if (!active) setDragDate((current) => (current === date ? null : current))
    },
    onDrop: (event: ReactDragEvent) => {
      if (!event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
      event.preventDefault()
      const taskId = event.dataTransfer.getData(TASK_DRAG_TYPE)
      clearDrag()
      if (taskId) onSchedule(taskId, date)
    }
  })

  const dragProps = (taskId: string) => ({
    onDragStartCapture: (event: ReactDragEvent<HTMLButtonElement>) => {
      event.dataTransfer.setData(TASK_DRAG_TYPE, taskId)
      event.dataTransfer.effectAllowed = 'move'
      clearDropZones(dragDepth.current)
      setDraggedTaskId(taskId)
      setDragDate(null)
      setMovedTaskId(null)
    },
    onDragEndCapture: clearDrag
  })

  return (
    <LayoutGroup id="task-week-drag">
      <section
        className="w1-weekview"
        aria-label="任务周视图"
        data-week-start={start}
        ref={boardRef}
      >
        <div className="w1-weekhead">
          <span className="w1-eyebrow">// 周视图</span>
          <b className="w1-weekrange">{range}</b>
          <span className="w1-weekcount">{count} 项</span>
          <span className="w1-weekspacer" />
          <button
            className="w1-wkbtn w1-inset-press"
            type="button"
            aria-label="上一周"
            onClick={() => setStart(shiftWeek(start, -1))}
          >
            ‹
          </button>
          <button
            className="w1-wkbtn w1-inset-press"
            type="button"
            onClick={() => setStart(startOfWeekKey(today))}
          >
            今天
          </button>
          <button
            className="w1-wkbtn w1-inset-press"
            type="button"
            aria-label="下一周"
            onClick={() => setStart(shiftWeek(start, 1))}
          >
            ›
          </button>
        </div>
        <p className="w1-weekhint">
          拖拽或 Alt + ←/→ 改期；未排期按 Alt + → 排到本周一。计划日期优先于截止日期。
        </p>

        {backlog.length > 0 ? (
          <div className="w1-weekbacklog">
            <span className="w1-weekbackloglabel">// 未排期</span>
            <div className="w1-weekbackloglist">
              {backlog.slice(0, 12).map((task) => {
                const dragging = draggedTaskId === task.id
                return (
                  <m.button
                    key={task.id}
                    className={`w1-wkchip${draggedTaskId === task.id ? ' dragging' : ''}${
                      movedTaskId === task.id ? ' moved' : ''
                    }`}
                    type="button"
                    draggable
                    data-task-id={task.id}
                    data-dragging={draggedTaskId === task.id ? 'true' : undefined}
                    style={
                      returnTaskId === task.id && returnTransitionActive
                        ? { viewTransitionName: sharedElementName('task', task.id) }
                        : undefined
                    }
                    layout={!reduceMotion && movedTaskId !== task.id && !dragging}
                    layoutId={
                      reduceMotion || movedTaskId === task.id || dragging
                        ? undefined
                        : `week-task-${task.id}`
                    }
                    transition={
                      reduceMotion || movedTaskId === task.id || dragging
                        ? { duration: 0 }
                        : { layout: { duration: DURATION.view, ease: EASE_OUT } }
                    }
                    aria-keyshortcuts="Alt+ArrowRight"
                    title={`${task.title} · Alt+→ 排到本周一`}
                    {...dragProps(task.id)}
                    onClick={(event) => onOpen(task.id, event.currentTarget)}
                    onKeyDown={(event) => {
                      if (!event.altKey || event.key !== 'ArrowRight') return
                      event.preventDefault()
                      scheduleBacklog(task.id)
                    }}
                  >
                    {task.title}
                  </m.button>
                )
              })}
              {backlog.length > 12 ? <i>+{backlog.length - 12}</i> : null}
            </div>
          </div>
        ) : null}

        <div className="w1-weekgrid">
          {groups.map((group) => {
            const weekday = weekdayOf(group.date)
            const weekend = weekday === 0 || weekday === 6
            return (
              <section
                key={group.date}
                className={[
                  'w1-wkday',
                  group.date === today ? 'today' : '',
                  weekend ? 'weekend' : '',
                  dragDate === group.date ? 'drop' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-week-date={group.date}
                data-drop-active={dragDate === group.date ? 'true' : undefined}
                {...dropProps(group.date)}
              >
                {dragDate === group.date ? (
                  <span className="w1-drophalo" aria-hidden="true">
                    <i />
                  </span>
                ) : null}
                <header className="w1-wkdayhead">
                  <span>周{WEEKDAY_CN[weekday]}</span>
                  <b>{group.date.slice(5)}</b>
                  <i>{group.tasks.length}</i>
                </header>
                {group.tasks.map((task) => {
                  const dragging = draggedTaskId === task.id
                  return (
                    <m.button
                      key={task.id}
                      className={`w1-wktask${draggedTaskId === task.id ? ' dragging' : ''}${
                        task.done ? ' done' : ''
                      }${task.priority ? ` p${task.priority}` : ''}${
                        movedTaskId === task.id ? ' moved' : ''
                      }`}
                      type="button"
                      draggable
                      data-task-id={task.id}
                      data-dragging={draggedTaskId === task.id ? 'true' : undefined}
                      style={
                        returnTaskId === task.id && returnTransitionActive
                          ? { viewTransitionName: sharedElementName('task', task.id) }
                          : undefined
                      }
                      layout={!reduceMotion && movedTaskId !== task.id && !dragging}
                      layoutId={
                        reduceMotion || movedTaskId === task.id || dragging
                          ? undefined
                          : `week-task-${task.id}`
                      }
                      transition={
                        reduceMotion || movedTaskId === task.id || dragging
                          ? { duration: 0 }
                          : { layout: { duration: DURATION.view, ease: EASE_OUT } }
                      }
                      aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                      title={`${task.title} · Alt+←/→ 移动一天`}
                      {...dragProps(task.id)}
                      onClick={(event) => onOpen(task.id, event.currentTarget)}
                      onKeyDown={(event) => {
                        if (!event.altKey) return
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
                        event.preventDefault()
                        moveTask(task.id, group.date, event.key === 'ArrowLeft' ? -1 : 1)
                      }}
                    >
                      {task.time !== '—' ? <time>{task.time}</time> : null}
                      <span className="w1-wktitle">{task.title}</span>
                      {task.tag ? <i>{task.tag}</i> : null}
                    </m.button>
                  )
                })}
                {dragDate === group.date ? (
                  <div className="w1-dropplaceholder" aria-hidden="true">
                    <span>放到 {group.date.slice(5)}</span>
                  </div>
                ) : null}
                {group.tasks.length === 0 && dragDate !== group.date ? (
                  <p className="w1-wkempty">拖到这里</p>
                ) : null}
              </section>
            )
          })}
        </div>
      </section>
    </LayoutGroup>
  )
}
