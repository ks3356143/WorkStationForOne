import { type DragEvent as ReactDragEvent, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { addDaysKey, dateKey } from '@shared/date-key'
import type { TaskDraft, TaskPatch } from '@shared/ipc'
import type { TaskScope, TaskViewMode } from '../../types'
import {
  filterTasksByScope,
  groupTasksByDate,
  listNameError,
  searchTasks,
  taskCounts,
  taskLists
} from '../../lib/todo'
import { useNow } from '../../lib/useNow'
import { useWorkstation } from '../../store/useWorkstation'
import { PlusIcon } from '../Glyphs'
import { StatePlaceholder } from '../StatePlaceholder'
import { dayCapacity } from '../../lib/capacity'
import { topThree } from '../../lib/focus'
import { scopeDropPatch, TASK_DRAG_TYPE } from '../../lib/dnd'
import { weekTaskDate } from '../../lib/week'
import {
  createSharedTransitionTracker,
  sharedElementName,
  taskBoardCursor,
  type SharedTransitionTracker,
  type TaskBoardMode,
  type TaskBoardReturnSource,
  withSharedElementTransition
} from '../../lib/shared-element'
import { withViewTransition } from '../../lib/view-transition'
import {
  DURATION,
  EASE_OUT,
  directionContentVariants,
  directionFromIndex,
  motionDisabled,
  type MotionDirection
} from '../../lib/motion'
import { CapacityBar } from './CapacityBar'
import { InboxTriageSheet } from './InboxTriageSheet'
import { MonthBoard } from './MonthBoard'
import { PlanningPanel } from './PlanningPanel'
import { SchedulePreview } from './SchedulePreview'
import { QuickAdd } from './QuickAdd'
import { TaskItem } from './TaskItem'
import { WeekBoard } from './WeekBoard'

const SMART_LISTS: { scope: TaskViewMode; label: string; key: string }[] = [
  { scope: 'inbox', label: '收集箱', key: '01' },
  { scope: 'today', label: '今天', key: '02' },
  { scope: 'upcoming', label: '即将到来', key: '03' },
  { scope: 'all', label: '全部任务', key: '04' },
  { scope: 'done', label: '已完成', key: '05' }
]

const EMPTY: Record<TaskViewMode, string> = {
  inbox: '收集箱是空的。',
  today: '今天没有待办。享受空白。',
  upcoming: '未来还没有排期。',
  all: '还没有任务。',
  done: '还没有完成记录。'
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const VIEW_MODES = ['list', 'week', 'month'] as const
type TaskDisplayMode = (typeof VIEW_MODES)[number]

function groupDateLabel(key: string, today: string): string {
  const [year, month, day] = key.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()]
  const prefix = key === addDaysKey(today, 1) ? '明天 · ' : ''
  const date = key.slice(0, 4) === today.slice(0, 4) ? key.slice(5) : key
  return `${prefix}${date} · 周${weekday}`
}

function dueDestination(key: string | undefined, today: string): string {
  if (!key) return ''
  if (key === today) return '今天'
  if (key === addDaysKey(today, 1)) return '明天'
  return key.slice(5)
}

interface TasksViewProps {
  notify: (text: string, action?: { label: string; run: () => void }, duration?: number) => void
}

let lastHandledComposeRequest = 0

export function TasksView({ notify }: TasksViewProps) {
  const tasks = useWorkstation((state) => state.tasks)
  const pendingCreateIds = useWorkstation((state) => state.pendingCreateIds)
  const tasksReady = useWorkstation((state) => state.tasksReady)
  const scope = useWorkstation((state) => state.taskScope)
  const setScope = useWorkstation((state) => state.setTaskScope)
  const composeTask = useWorkstation((state) => state.composeTask)
  const createTaskAgentSession = useWorkstation((state) => state.createTaskAgentSession)
  const taskComposerRequest = useWorkstation((state) => state.taskComposerRequest)
  const taskJumpId = useWorkstation((state) => state.taskJumpId)
  const clearTaskJump = useWorkstation((state) => state.clearTaskJump)
  const openTask = useWorkstation((state) => state.openTask)
  const lastAddedTaskId = useWorkstation((state) => state.lastAddedTaskId)
  const clearLastAddedTask = useWorkstation((state) => state.clearLastAddedTask)
  const toggleTask = useWorkstation((state) => state.toggleTask)
  const addTask = useWorkstation((state) => state.addTask)
  const updateTask = useWorkstation((state) => state.updateTask)
  const removeTask = useWorkstation((state) => state.removeTask)
  const restoreTask = useWorkstation((state) => state.restoreTask)

  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const jumpBusy = useRef(false)
  const [planningOpen, setPlanningOpen] = useState(false)
  const [triageOpen, setTriageOpen] = useState(false)
  const triageButtonRef = useRef<HTMLButtonElement>(null)
  const [dragTarget, setDragTarget] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<TaskDisplayMode>('list')
  const [sharedTaskId, setSharedTaskId] = useState<string | null>(null)
  const [listSharedTaskId, setListSharedTaskId] = useState<string | null>(null)
  const [listReturningTaskId, setListReturningTaskId] = useState<string | null>(null)
  const listTransitionRef = useRef<SharedTransitionTracker | null>(null)
  listTransitionRef.current ??= createSharedTransitionTracker()
  const listTransition = listTransitionRef.current
  const boardReturnRef = useRef<TaskBoardReturnSource | null>(null)
  const boardReturnTokenRef = useRef(0)
  const returnNameTimerRef = useRef<number | null>(null)
  const [returningTaskId, setReturningTaskId] = useState<string | null>(null)
  const [returnFocusTaskId, setReturnFocusTaskId] = useState<string | null>(null)
  const [returnNameActive, setReturnNameActive] = useState(false)
  const sharedTaskTransitionRef = useRef<SharedTransitionTracker | null>(null)
  sharedTaskTransitionRef.current ??= createSharedTransitionTracker()
  const sharedTaskTransition = sharedTaskTransitionRef.current
  const [viewDirection, setViewDirection] = useState<MotionDirection>(1)
  const [scopeDirection, setScopeDirection] = useState<MotionDirection>(0)
  const reduceMotion = motionDisabled()
  useEffect(
    () => () => {
      if (returnNameTimerRef.current) window.clearTimeout(returnNameTimerRef.current)
    },
    []
  )
  const [dayFilter, setDayFilter] = useState<string | null>(null)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const renameTaskList = useWorkstation((state) => state.renameTaskList)
  const addSubtask = useWorkstation((state) => state.addSubtask)
  const [threeOnly, setThreeOnly] = useState(false)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const now = useNow(60_000)
  const today = dateKey(now)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const capacity = dayCapacity(tasks, today, nowMinutes)

  const counts = taskCounts(tasks, today)
  const activeList = scope.startsWith('list:') ? scope.slice('list:'.length) : undefined
  const lists = taskLists(tasks, activeList)
  const listNames = lists.map((item) => item.name)
  const viewModeRef = useRef(viewMode)
  const scopeRef = useRef(scope)
  viewModeRef.current = viewMode
  scopeRef.current = scope
  const scopeTargets: TaskScope[] = [
    ...SMART_LISTS.map((item) => item.scope),
    ...lists.map((item) => `list:${item.name}` as const)
  ]
  const scopeTargetsRef = useRef(scopeTargets)
  scopeTargetsRef.current = scopeTargets
  const changeViewMode = useCallback((next: TaskDisplayMode) => {
    const previous = viewModeRef.current
    if (next === previous) return
    setViewDirection(directionFromIndex(VIEW_MODES.indexOf(previous), VIEW_MODES.indexOf(next)))
    viewModeRef.current = next
    setViewMode(next)
    setDayFilter(null)
  }, [])
  const changeScope = useCallback(
    (next: TaskScope) => {
      const previous = scopeRef.current
      if (next === previous) return
      const targets = scopeTargetsRef.current
      const previousIndex = targets.indexOf(previous)
      const nextIndex = targets.indexOf(next)
      setScopeDirection(directionFromIndex(Math.max(previousIndex, 0), Math.max(nextIndex, 0)))
      scopeRef.current = next
      setScope(next)
    },
    [setScope]
  )
  const viewVariants = directionContentVariants(viewDirection)
  const scopeVariants = directionContentVariants(scopeDirection)
  const searching = query.trim().length > 0
  // 三件事模式从「全部未完成」里挑，不受当前清单限制——它要回答的是「今天先做哪三件」
  const three = topThree(tasks, today)
  const scoped = threeOnly
    ? three
    : searching
      ? searchTasks(tasks, query)
      : filterTasksByScope(tasks, scope, today)
  const visible = dayFilter ? scoped.filter((task) => weekTaskDate(task) === dayFilter) : scoped
  const completedVisible = visible.reduce((count, task) => count + (task.done ? 1 : 0), 0)
  const title = dayFilter
    ? `${dayFilter.slice(5).replace('-', '.')} 的任务`
    : viewMode === 'week'
      ? '本周'
      : viewMode === 'month'
        ? '本月'
        : (activeList ?? SMART_LISTS.find((item) => item.scope === scope)?.label ?? '任务')

  const openFromBoard = (taskId: string, source: HTMLElement) => {
    const task = tasks.find((item) => item.id === taskId)
    if (!task) return
    const board = source.closest<HTMLElement>('[data-week-start],[data-month-cursor]')
    if (!board) return
    const mode: TaskBoardMode = board?.dataset.weekStart ? 'week' : 'month'
    const cursor = taskBoardCursor(source, mode)
    if (!cursor) return
    const returnSource: TaskBoardReturnSource = {
      taskId,
      mode,
      cursor
    }
    boardReturnRef.current = returnSource
    boardReturnTokenRef.current += 1
    if (returnNameTimerRef.current) {
      window.clearTimeout(returnNameTimerRef.current)
      returnNameTimerRef.current = null
    }
    setReturningTaskId(null)
    setReturnFocusTaskId(null)
    setReturnNameActive(false)
    const token = sharedTaskTransition.start(taskId)
    const transition = withSharedElementTransition(
      source,
      sharedElementName('task', taskId),
      () => {
        setSharedTaskId(taskId)
        changeViewMode('list')
        setDayFilter(null)
        openTask(taskId)
      }
    )
    const clearShared = () => {
      if (sharedTaskTransition.clear(token)) setSharedTaskId(null)
    }
    if (transition) void transition.finished.finally(clearShared).catch(() => {})
    else clearShared()
  }
  const scheduleFromBoard = (taskId: string, date: string, options?: { instant?: boolean }) => {
    const task = tasks.find((item) => item.id === taskId)
    if (!task) return
    const previous = task.plannedFor ?? null
    const apply = () => updateTask(taskId, { plannedFor: date })
    if (options?.instant) apply()
    else withViewTransition(apply)
    notify(
      `已排到 ${date.slice(5).replace('-', '.')}`,
      {
        label: '撤销',
        run: () => withViewTransition(() => updateTask(taskId, { plannedFor: previous }))
      },
      5000
    )
  }
  const openDayFromBoard = (date: string) => {
    changeViewMode('list')
    changeScope('all')
    setQuery('')
    setThreeOnly(false)
    setDayFilter(date)
  }

  const beginRename = (name: string) => {
    setRenaming(name)
    setRenameDraft(name)
    setRenameError(null)
  }

  const cancelRename = () => {
    setRenaming(null)
    setRenameError(null)
  }

  const commitRename = () => {
    if (!renaming) return
    const error = listNameError(renameDraft, listNames, renaming)
    if (error) {
      setRenameError(error)
      return
    }
    const next = renameDraft.trim()
    if (next !== renaming) {
      setScopeDirection(0)
      renameTaskList(renaming, next)
    }
    setRenaming(null)
    setRenameError(null)
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: scope/query 是触发条件，切换清单或改搜索词时收起详情
  useEffect(() => {
    if (jumpBusy.current) return
    setExpandedId(null)
    setDayFilter(null)
  }, [scope, query])

  // 全局搜索/提醒中心跳转：展开详情、滚到行并把焦点交还任务行
  useEffect(() => {
    if (!taskJumpId) return
    jumpBusy.current = true
    changeViewMode('list')
    setQuery('')
    setThreeOnly(false)
    setExpandedId(taskJumpId)
    clearTaskJump()
    const focus = () => {
      const row = document.getElementById(`todo-row-${taskJumpId}`)
      row?.scrollIntoView({ block: 'center' })
      row?.focus()
    }
    const frame = requestAnimationFrame(focus)
    const timer = window.setTimeout(() => {
      focus()
      jumpBusy.current = false
    }, 180)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [taskJumpId, clearTaskJump, changeViewMode])

  const finishListTransition = useCallback(
    (token: number, taskId: string) => {
      if (!listTransition.clear(token)) return
      setListSharedTaskId(null)
      setListReturningTaskId(null)
      requestAnimationFrame(() => document.getElementById(`todo-row-${taskId}`)?.focus())
    },
    [listTransition]
  )

  const expandListTask = useCallback(
    (taskId: string, source: HTMLElement | null) => {
      const token = listTransition.start(taskId)
      const transition = withSharedElementTransition(
        source,
        sharedElementName('task', taskId),
        () => {
          setSharedTaskId(null)
          setListSharedTaskId(taskId)
          setExpandedId(taskId)
        }
      )
      if (transition)
        void transition.finished.finally(() => finishListTransition(token, taskId)).catch(() => {})
      else finishListTransition(token, taskId)
    },
    [finishListTransition, listTransition]
  )

  const collapseListTask = useCallback(
    (taskId: string, update?: () => void) => {
      const source = document.getElementById(`todo-title-${taskId}`)
      const token = listTransition.start(taskId)
      const transition = withSharedElementTransition(
        source,
        sharedElementName('task', taskId),
        () => {
          setExpandedId(null)
          setListSharedTaskId(null)
          setListReturningTaskId(taskId)
          update?.()
        }
      )
      if (transition)
        void transition.finished.finally(() => finishListTransition(token, taskId)).catch(() => {})
      else finishListTransition(token, taskId)
    },
    [finishListTransition, listTransition]
  )

  const returnTaskToBoard = useCallback(
    (taskId: string, update?: () => void) => {
      const returnSource = boardReturnRef.current
      const returnToken = boardReturnTokenRef.current
      const row = Array.from(document.querySelectorAll<HTMLElement>('.w1-todorowwrap')).find(
        (item) => item.dataset.taskId === taskId
      )
      if (!returnSource || returnSource.taskId !== taskId) {
        collapseListTask(taskId, update)
        return
      }
      const finish = () => {
        let attempts = 0
        const cleanup = () => {
          if (returnToken !== boardReturnTokenRef.current) return
          setReturnNameActive(false)
          setReturnFocusTaskId(null)
          boardReturnRef.current = null
        }
        const focusTarget = () => {
          const target = Array.from(
            document.querySelectorAll<HTMLElement>('.w1-wkchip, .w1-wktask, .w1-mtask')
          ).find((item) => item.dataset.taskId === taskId)
          if (target) {
            target.focus()
            cleanup()
            return
          }
          attempts += 1
          if (attempts < 12) window.setTimeout(focusTarget, 50)
          else cleanup()
        }
        focusTarget()
      }
      const transition = withSharedElementTransition(row, sharedElementName('task', taskId), () => {
        setExpandedId(null)
        setSharedTaskId(null)
        setReturningTaskId(taskId)
        setReturnFocusTaskId(taskId)
        setReturnNameActive(true)
        update?.()
        setQuery('')
        setThreeOnly(false)
        changeScope('all')
        changeViewMode(returnSource.mode)
        setDayFilter(null)
      })
      if (returnNameTimerRef.current) window.clearTimeout(returnNameTimerRef.current)
      returnNameTimerRef.current = window.setTimeout(() => {
        if (returnToken === boardReturnTokenRef.current) setReturnNameActive(false)
      }, 800)
      if (transition) void transition.finished.finally(finish).catch(() => {})
      else finish()
    },
    [changeScope, changeViewMode, collapseListTask]
  )

  // 详情打开后焦点可能落在行外（日期、清单栏），Esc 仍应收起。
  useEffect(() => {
    if (!expandedId) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (event.isComposing || event.keyCode === 229) return
      // 事件目标可能是 window/document（合成事件或失焦），不能直接调 closest
      if (event.target instanceof Element && event.target.closest('.w1-todosearch')) return
      returnTaskToBoard(expandedId)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expandedId, returnTaskToBoard])

  useEffect(() => {
    if (taskComposerRequest === lastHandledComposeRequest) return
    lastHandledComposeRequest = taskComposerRequest
    setQuery('')
    if (scope === 'done') changeScope('today')
  }, [taskComposerRequest, scope, changeScope])

  useEffect(() => {
    if (!lastAddedTaskId) return
    const timer = window.setTimeout(clearLastAddedTask, 900)
    return () => window.clearTimeout(timer)
  }, [lastAddedTaskId, clearLastAddedTask])

  const dragProps = (target: TaskScope) => {
    const patch = scopeDropPatch(target, today)
    if (!patch) return {}
    return {
      onDragOver: (event: ReactDragEvent) => {
        if (!event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setDragTarget((current) => (current === target ? current : target))
      },
      onDragLeave: () => {
        setDragTarget((current) => (current === target ? null : current))
      },
      onDrop: (event: ReactDragEvent) => {
        event.preventDefault()
        setDragTarget(null)
        const taskId = event.dataTransfer.getData(TASK_DRAG_TYPE)
        if (!taskId) return
        withViewTransition(() => updateTask(taskId, patch))
      }
    }
  }

  const handleAdd = (draft: TaskDraft) => {
    withViewTransition(() => addTask(draft))
    const destination =
      [draft.list ? `#${draft.list}` : '', dueDestination(draft.dueDate, today), draft.time ?? '']
        .filter(Boolean)
        .join(' · ') || '收集箱'
    const label = draft.title.length > 24 ? `${draft.title.slice(0, 24)}…` : draft.title
    notify(`已添加「${label}」 · ${destination}`)
  }

  const countFor = (target: TaskViewMode) => counts[target]

  const groups = searching
    ? [{ key: 'search', label: '', tasks: visible }]
    : scope === 'upcoming'
      ? groupTasksByDate(visible).map((group) => ({
          key: group.date,
          label: groupDateLabel(group.date, today),
          tasks: group.tasks
        }))
      : [{ key: scope, label: '', tasks: visible }]

  return (
    <section
      className="w1-workspace w1-todos"
      aria-label="任务工作区"
      data-return-source={boardReturnRef.current?.taskId ?? ''}
      data-return-mode={boardReturnRef.current?.mode ?? ''}
    >
      <aside className="w1-todorail" aria-label="任务视图与清单">
        <div className="w1-todorailhead">
          <span className="w1-eyebrow">// 视图</span>
          <button className="w1-todonew" type="button" onClick={composeTask}>
            <PlusIcon width={10} height={10} />
            新建
          </button>
        </div>

        <div className="w1-todonav" role="group" aria-label="智能清单">
          {SMART_LISTS.map((item) => (
            <button
              key={item.scope}
              type="button"
              className={`w1-todorow${scope === item.scope ? ' on' : ''}${
                dragTarget === item.scope ? ' drop' : ''
              }`}
              aria-pressed={scope === item.scope}
              onClick={() => {
                setQuery('')
                changeViewMode('list')
                changeScope(item.scope)
              }}
              {...dragProps(item.scope)}
            >
              {scope === item.scope ? (
                <m.span
                  className="w1-todoselect"
                  layoutId={reduceMotion ? undefined : 'task-scope-active'}
                  transition={
                    reduceMotion ? { duration: 0 } : { duration: DURATION.ui, ease: EASE_OUT }
                  }
                />
              ) : null}
              <span className="w1-todokey">{item.key}</span>
              <span className="w1-todolabel">{item.label}</span>
              <span className="w1-todocount">{countFor(item.scope)}</span>
            </button>
          ))}
        </div>

        {lists.length > 0 ? (
          <div className="w1-todogroup">
            <span className="w1-todogrouplabel">// 清单</span>
            {lists.map((item) => {
              const target = `list:${item.name}` as const
              if (renaming === item.name) {
                return (
                  <div key={item.name} className="w1-todolistrow renaming">
                    <input
                      className="w1-todorenaming"
                      value={renameDraft}
                      autoFocus
                      maxLength={80}
                      aria-label={`重命名清单 ${item.name}`}
                      onChange={(event) => {
                        setRenameDraft(event.target.value)
                        setRenameError(null)
                      }}
                      onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing || event.keyCode === 229) return
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          commitRename()
                        } else if (event.key === 'Escape') {
                          event.preventDefault()
                          event.stopPropagation()
                          cancelRename()
                        }
                      }}
                      onBlur={cancelRename}
                    />
                    {renameError ? (
                      <span className="w1-todolisthint" role="alert">
                        {renameError}
                      </span>
                    ) : null}
                  </div>
                )
              }
              return (
                <div key={item.name} className="w1-todolistrow">
                  <button
                    type="button"
                    className={`w1-todorow${scope === target ? ' on' : ''}${
                      dragTarget === target ? ' drop' : ''
                    }`}
                    aria-pressed={scope === target}
                    onClick={() => {
                      setQuery('')
                      changeViewMode('list')
                      changeScope(target)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'F2') {
                        event.preventDefault()
                        beginRename(item.name)
                      }
                    }}
                    {...dragProps(target)}
                  >
                    {scope === target ? (
                      <m.span
                        className="w1-todoselect"
                        layoutId={reduceMotion ? undefined : 'task-scope-active'}
                        transition={
                          reduceMotion ? { duration: 0 } : { duration: DURATION.ui, ease: EASE_OUT }
                        }
                      />
                    ) : null}
                    <span className="w1-todokey">#</span>
                    <span className="w1-todolabel">{item.name}</span>
                    <span className="w1-todocount">{item.count}</span>
                  </button>
                  <button
                    type="button"
                    className="w1-todolistedit"
                    aria-label={`重命名清单 ${item.name}`}
                    title="重命名（F2）"
                    onClick={() => beginRename(item.name)}
                  >
                    ✎
                  </button>
                </div>
              )
            })}
          </div>
        ) : null}

        <div className="w1-todorailfoot">
          <kbd>^⇧N</kbd>
          <span>随时捕获新任务</span>
        </div>
      </aside>

      <div className="w1-todomain">
        <header className="w1-todohead">
          <div>
            <div className="w1-date">
              <i>//</i> 任务
            </div>
            <h1 className="w1-todotitle">
              {title}
              <span>.</span>
            </h1>
            <div className="w1-todosub">
              {searching ? (
                <>
                  搜索 <b>{visible.length}</b> 项
                </>
              ) : scope === 'inbox' ? (
                <>
                  <span className="w1-subtag">收集箱</span>
                  <b>{counts.inbox}</b> 条待整理
                  {counts.inbox > 0 ? (
                    <button
                      ref={triageButtonRef}
                      className="w1-todointriage"
                      type="button"
                      onClick={() => setTriageOpen(true)}
                    >
                      开始整理
                    </button>
                  ) : null}
                </>
              ) : (
                <>
                  <span className="w1-subtag">今日</span>
                  <b>{counts.today}</b> 项 · 未完成 <b>{counts.all}</b> · 已完成{' '}
                  <b>{counts.done}</b>
                </>
              )}
            </div>
          </div>

          <div className="w1-todosearch">
            <span aria-hidden="true">&gt;</span>
            <input
              value={query}
              placeholder="搜索任务、备注与清单…"
              aria-label="搜索任务"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  setQuery('')
                }
              }}
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')} aria-label="清空任务搜索">
                清空
              </button>
            ) : null}
          </div>
        </header>

        <div className="w1-caprow">
          <CapacityBar capacity={capacity} />
          <button className="w1-planbtn" type="button" onClick={() => setPlanningOpen(true)}>
            计划今天
          </button>
          <button className="w1-planbtn" type="button" onClick={() => setScheduleOpen(true)}>
            排程预览
          </button>
          <button
            className={`w1-planbtn${threeOnly ? ' on' : ''}`}
            type="button"
            aria-pressed={threeOnly}
            title="从全部未完成任务里挑出最该动手的三件"
            onClick={() => {
              changeViewMode('list')
              setThreeOnly((current) => !current)
              setQuery('')
              changeScope('all')
            }}
          >
            只做三件事
          </button>
          <div className="w1-viewseg" role="group" aria-label="任务视图模式">
            {VIEW_MODES.map((mode) => (
              <button
                key={mode}
                className={`w1-planbtn${viewMode === mode ? ' on' : ''}`}
                type="button"
                aria-pressed={viewMode === mode}
                title={
                  mode === 'list'
                    ? '列表视图'
                    : mode === 'week'
                      ? '按周查看并拖拽改期'
                      : '按月查看负载并拖拽改期'
                }
                onClick={() => {
                  changeViewMode(mode)
                  setDayFilter(null)
                  if (mode !== 'list') {
                    changeScope('all')
                    setQuery('')
                    setThreeOnly(false)
                  }
                }}
              >
                {viewMode === mode ? (
                  <m.span
                    className="w1-viewselect"
                    layoutId={reduceMotion ? undefined : 'task-view-active'}
                    transition={
                      reduceMotion ? { duration: 0 } : { duration: DURATION.ui, ease: EASE_OUT }
                    }
                  />
                ) : null}
                <span className="w1-viewlabel">
                  {mode === 'list' ? '列表' : mode === 'week' ? '周' : '月'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {threeOnly ? (
          <div className="w1-threebar" role="status">
            <b>// 只做三件事</b>
            <span>
              {three.length > 0
                ? `从 ${tasks.filter((task) => !task.done).length} 条未完成里挑了 ${three.length} 条，完成一件会自动补位`
                : '没有未完成的任务了'}
            </span>
            <button type="button" onClick={() => setThreeOnly(false)}>
              退出
            </button>
          </div>
        ) : null}

        {dayFilter && viewMode === 'list' ? (
          <div className="w1-threebar" role="status">
            <b>// {dayFilter} 的任务</b>
            <span>{visible.length} 项 · 来自月视图</span>
            <button type="button" onClick={() => setDayFilter(null)}>
              清除
            </button>
          </div>
        ) : null}

        {scope !== 'done' && !searching ? (
          <QuickAdd
            scope={scope}
            today={today}
            focusSignal={taskComposerRequest}
            onAdd={handleAdd}
          />
        ) : null}

        <AnimatePresence initial={false} mode="popLayout">
          <m.div
            key={viewMode}
            className="w1-taskmode"
            variants={viewVariants}
            initial={
              sharedTaskId || boardReturnRef.current ? false : reduceMotion ? false : 'initial'
            }
            animate="animate"
            exit={reduceMotion || sharedTaskId || boardReturnRef.current ? undefined : 'exit'}
            transition={{ duration: DURATION.ui, ease: EASE_OUT }}
          >
            {(viewMode === 'week' || viewMode === 'month') && !searching && !threeOnly ? (
              viewMode === 'week' ? (
                <WeekBoard
                  tasks={tasks}
                  today={today}
                  onOpen={openFromBoard}
                  onSchedule={scheduleFromBoard}
                  returnTaskId={returningTaskId}
                  returnFocusTaskId={returnFocusTaskId}
                  returnTransitionActive={returnNameActive}
                  returnCursor={boardReturnRef.current?.cursor ?? null}
                />
              ) : (
                <MonthBoard
                  tasks={tasks}
                  today={today}
                  onOpen={openFromBoard}
                  onOpenDay={openDayFromBoard}
                  onSchedule={scheduleFromBoard}
                  returnTaskId={returningTaskId}
                  returnFocusTaskId={returnFocusTaskId}
                  returnTransitionActive={returnNameActive}
                  returnCursor={boardReturnRef.current?.cursor ?? null}
                />
              )
            ) : (
              <AnimatePresence initial={false} mode="popLayout">
                <m.div
                  key={scope}
                  className="w1-taskscope"
                  variants={scopeVariants}
                  initial={
                    sharedTaskId || boardReturnRef.current
                      ? false
                      : reduceMotion
                        ? false
                        : 'initial'
                  }
                  animate="animate"
                  exit={reduceMotion || sharedTaskId || boardReturnRef.current ? undefined : 'exit'}
                  transition={{ duration: DURATION.ui, ease: EASE_OUT }}
                >
                  <div className="w1-todoscroll">
                    {groups.map((group) => (
                      <div
                        className="w1-todogroupblock"
                        key={group.key}
                        role="list"
                        aria-label={searching ? '搜索结果' : group.label || title}
                      >
                        {group.label ? (
                          <div className="w1-todogroupdate">
                            <span>{group.label}</span>
                            <small>{group.tasks.length}</small>
                          </div>
                        ) : null}

                        {group.tasks.map((task) => (
                          <TaskItem
                            key={task.id}
                            task={task}
                            tasks={tasks}
                            today={today}
                            lists={listNames}
                            expanded={expandedId === task.id}
                            pending={pendingCreateIds.has(task.id)}
                            highlight={task.id === lastAddedTaskId}
                            sharedTransitionName={
                              task.id === sharedTaskId
                                ? sharedElementName('task', task.id)
                                : undefined
                            }
                            detailTransitionName={
                              task.id === listSharedTaskId
                                ? sharedElementName('task', task.id)
                                : undefined
                            }
                            returningTransitionName={
                              task.id === listReturningTaskId
                                ? sharedElementName('task', task.id)
                                : undefined
                            }
                            onToggle={() => withViewTransition(() => toggleTask(task.id))}
                            onAddSubtask={(title) =>
                              withViewTransition(() => addSubtask(task.id, title))
                            }
                            onToggleSubtask={(id) => withViewTransition(() => toggleTask(id))}
                            onExpand={(source) => {
                              if (expandedId === task.id) {
                                returnTaskToBoard(task.id)
                                return
                              }
                              if (boardReturnRef.current?.taskId !== task.id) {
                                boardReturnTokenRef.current += 1
                                if (returnNameTimerRef.current) {
                                  window.clearTimeout(returnNameTimerRef.current)
                                  returnNameTimerRef.current = null
                                }
                                boardReturnRef.current = null
                                setReturningTaskId(null)
                                setReturnFocusTaskId(null)
                                setReturnNameActive(false)
                              }
                              expandListTask(task.id, source)
                            }}
                            onHandoff={async ({ patch, prompt }) => {
                              const saved = await updateTask(task.id, patch)
                              if (!saved) throw new Error('任务保存失败，未创建 Agent 会话')
                              try {
                                await createTaskAgentSession(task.id, prompt)
                              } catch (error) {
                                const reason = error instanceof Error ? error.message : '未知错误'
                                throw new Error(`会话创建失败，任务已保存，可重试：${reason}`)
                              }
                              boardReturnTokenRef.current += 1
                              if (returnNameTimerRef.current) {
                                window.clearTimeout(returnNameTimerRef.current)
                                returnNameTimerRef.current = null
                              }
                              boardReturnRef.current = null
                              setReturningTaskId(null)
                              setReturnFocusTaskId(null)
                              setReturnNameActive(false)
                              setExpandedId(null)
                            }}
                            onSave={(patch: TaskPatch) => {
                              returnTaskToBoard(task.id, () => updateTask(task.id, patch))
                            }}
                            onDelete={() => {
                              const removedTask = task
                              const removedIndex = tasks.findIndex((item) => item.id === task.id)
                              boardReturnTokenRef.current += 1
                              if (returnNameTimerRef.current) {
                                window.clearTimeout(returnNameTimerRef.current)
                                returnNameTimerRef.current = null
                              }
                              boardReturnRef.current = null
                              setReturningTaskId(null)
                              setReturnFocusTaskId(null)
                              setReturnNameActive(false)
                              withViewTransition(() => {
                                removeTask(task.id)
                                setExpandedId(null)
                              })
                              notify(
                                `已删除「${task.title}」`,
                                {
                                  label: '撤销',
                                  run: () =>
                                    withViewTransition(() => restoreTask(removedTask, removedIndex))
                                },
                                6000
                              )
                              requestAnimationFrame(() =>
                                document
                                  .querySelector<HTMLInputElement>('.w1-todosearch input')
                                  ?.focus()
                              )
                            }}
                            onCollapse={() => returnTaskToBoard(task.id)}
                          />
                        ))}
                      </div>
                    ))}

                    {!tasksReady ? (
                      <StatePlaceholder kind="loading" rows={4} />
                    ) : visible.length === 0 ? (
                      <div className="w1-todoempty">
                        <b>
                          {searching
                            ? '没有匹配的任务。'
                            : (EMPTY[scope as TaskViewMode] ?? '这个清单还是空的。')}
                        </b>
                        <span>
                          {searching
                            ? '换个关键词，或清空搜索回到当前视图。'
                            : scope === 'done'
                              ? '完成任务后会出现在这里。'
                              : '在下方输入一行，Enter 即可添加。'}
                        </span>
                      </div>
                    ) : (
                      <div className="w1-todoend">
                        <span>// END</span>
                        <b>
                          {visible.length} 项
                          {completedVisible > 0 ? ` · ${completedVisible} 完成` : ''}
                        </b>
                      </div>
                    )}
                  </div>
                </m.div>
              </AnimatePresence>
            )}
          </m.div>
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {scheduleOpen ? (
          <SchedulePreview
            tasks={tasks}
            today={today}
            nowMinutes={nowMinutes}
            onAccept={(changes) => {
              for (const change of changes) {
                updateTask(change.taskId, { time: change.time, plannedFor: today })
              }
              setScheduleOpen(false)
              notify(`已排入 ${changes.length} 项时间`)
            }}
            onClose={() => setScheduleOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {planningOpen ? (
          <PlanningPanel
            tasks={tasks}
            today={today}
            nowMinutes={nowMinutes}
            onPlan={(taskId) => updateTask(taskId, { plannedFor: today })}
            onUnplan={(taskId) => updateTask(taskId, { plannedFor: null })}
            onClose={() => setPlanningOpen(false)}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence
        onExitComplete={() => {
          if (triageButtonRef.current) triageButtonRef.current.focus()
          else document.querySelector<HTMLElement>('.w1-todorow.on')?.focus()
        }}
      >
        {triageOpen ? <InboxTriageSheet onClose={() => setTriageOpen(false)} /> : null}
      </AnimatePresence>
    </section>
  )
}
