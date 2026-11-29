import { useEffect, useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import { LayoutGroup, m } from 'motion/react'
import type { Task } from '../../types'
import { WEEKDAY_CN } from '../../lib/date'
import {
  clearDropZones,
  enterDropZone,
  isDropZoneRelated,
  leaveDropZone,
  TASK_DRAG_TYPE
} from '../../lib/dnd'
import { dayLoad, groupTasksByMonth, monthGrid, monthLabel, shiftMonth } from '../../lib/month'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import { sharedElementName } from '../../lib/shared-element'

interface MonthBoardProps {
  tasks: Task[]
  today: string
  onOpen: (taskId: string, source: HTMLElement) => void
  onOpenDay: (date: string) => void
  onSchedule: (taskId: string, date: string, options?: { instant?: boolean }) => void
  returnTaskId?: string | null
  returnFocusTaskId?: string | null
  returnCursor?: string | null
  returnTransitionActive?: boolean
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

function monthCursor(date: string): { year: number; month: number } {
  const [year, month] = date.split('-').map(Number)
  return { year, month }
}

export function MonthBoard({
  tasks,
  today,
  onOpen,
  onOpenDay,
  onSchedule,
  returnTaskId = null,
  returnFocusTaskId = null,
  returnCursor = null,
  returnTransitionActive = false
}: MonthBoardProps) {
  const [cursor, setCursor] = useState(() => monthCursor(returnCursor ?? today))
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null)
  const [dragDate, setDragDate] = useState<string | null>(null)
  const dragDepth = useRef(new Map<string, number>())
  const boardRef = useRef<HTMLElement>(null)
  const reduceMotion = motionDisabled()
  const cells = monthGrid(cursor.year, cursor.month)
  const groups = groupTasksByMonth(tasks, cells)
  const count = groups.reduce((total, group) => total + group.tasks.length, 0)

  useEffect(() => {
    if (returnCursor) setCursor(monthCursor(returnCursor))
  }, [returnCursor])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 返回月份或任务变化后需重新尝试聚焦目标 chip
  useEffect(() => {
    if (!returnFocusTaskId) return
    const target = boardRef.current?.querySelector<HTMLElement>(
      `[data-task-id="${returnFocusTaskId}"]`
    )
    if (!target) return
    target.focus()
  }, [returnFocusTaskId, returnCursor, cursor, tasks])

  const go = (delta: number) => setCursor(shiftMonth(cursor.year, cursor.month, delta))
  const goToday = () => {
    const [year, month] = today.split('-').map(Number)
    setCursor({ year, month })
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
    },
    onDragEndCapture: clearDrag
  })

  return (
    <LayoutGroup id="task-month-drag">
      <section
        className="w1-monthview"
        aria-label="任务月视图"
        data-month-cursor={`${cursor.year}-${cursor.month}`}
        data-return-task={returnTaskId ?? ''}
        data-return-focus-task={returnFocusTaskId ?? ''}
        ref={boardRef}
      >
        <div className="w1-weekhead">
          <span className="w1-eyebrow">// 月视图</span>
          <b className="w1-weekrange">{monthLabel(cursor.year, cursor.month)}</b>
          <span className="w1-weekcount">{count} 项</span>
          <span className="w1-weekspacer" />
          <button
            className="w1-wkbtn w1-inset-press"
            type="button"
            aria-label="上个月"
            onClick={() => go(-1)}
          >
            ‹
          </button>
          <button className="w1-wkbtn w1-inset-press" type="button" onClick={goToday}>
            本月
          </button>
          <button
            className="w1-wkbtn w1-inset-press"
            type="button"
            aria-label="下个月"
            onClick={() => go(1)}
          >
            ›
          </button>
        </div>
        <p className="w1-weekhint">
          拖拽任务到某天改期；点日期查看当天清单。计划日期优先于截止日期。
        </p>

        <div className="w1-monthweekdays">
          {WEEKDAY_ORDER.map((weekday) => (
            <span key={weekday}>周{WEEKDAY_CN[weekday]}</span>
          ))}
        </div>

        <div className="w1-monthgrid">
          {groups.map((group) => {
            const load = dayLoad(group.tasks.length)
            const visibleTasks = group.tasks.slice(0, 2)
            const returnTask = group.tasks.find((task) => task.id === returnTaskId)
            if (returnTask && !visibleTasks.some((task) => task.id === returnTask.id)) {
              visibleTasks[1] = returnTask
            }
            return (
              <section
                key={group.day}
                className={[
                  'w1-mday',
                  group.inMonth ? '' : 'out',
                  group.day === today ? 'today' : '',
                  dragDate === group.day ? 'drop' : '',
                  `load-${load}`
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-month-date={group.day}
                data-drop-active={dragDate === group.day ? 'true' : undefined}
                {...dropProps(group.day)}
              >
                {dragDate === group.day ? (
                  <span className="w1-drophalo" aria-hidden="true">
                    <i />
                  </span>
                ) : null}
                <button
                  className="w1-mdaynum"
                  type="button"
                  aria-label={`${group.day} · ${group.tasks.length} 项，查看当天`}
                  onClick={() => onOpenDay(group.day)}
                >
                  <b>{Number(group.day.slice(8))}</b>
                  {group.tasks.length > 0 ? <i>{group.tasks.length}</i> : null}
                </button>
                <div className="w1-mtasks">
                  {visibleTasks.map((task) => {
                    const dragging = draggedTaskId === task.id
                    return (
                      <m.button
                        key={task.id}
                        className={`w1-mtask${draggedTaskId === task.id ? ' dragging' : ''}${
                          task.done ? ' done' : ''
                        }${task.priority ? ` p${task.priority}` : ''}`}
                        type="button"
                        draggable
                        data-task-id={task.id}
                        data-dragging={draggedTaskId === task.id ? 'true' : undefined}
                        style={
                          returnTaskId === task.id && returnTransitionActive
                            ? { viewTransitionName: sharedElementName('task', task.id) }
                            : undefined
                        }
                        layout={!reduceMotion && !dragging}
                        layoutId={reduceMotion || dragging ? undefined : `month-task-${task.id}`}
                        transition={
                          reduceMotion || dragging
                            ? { duration: 0 }
                            : { layout: { duration: DURATION.view, ease: EASE_OUT } }
                        }
                        title={task.title}
                        {...dragProps(task.id)}
                        onClick={(event) => onOpen(task.id, event.currentTarget)}
                      >
                        {task.title}
                      </m.button>
                    )
                  })}
                  {group.tasks.length > 2 ? (
                    <span className="w1-mmore">+{group.tasks.length - 2}</span>
                  ) : null}
                  {dragDate === group.day ? (
                    <div className="w1-dropplaceholder" aria-hidden="true">
                      <span>放到 {group.day.slice(5)}</span>
                    </div>
                  ) : null}
                </div>
              </section>
            )
          })}
        </div>
      </section>
    </LayoutGroup>
  )
}
