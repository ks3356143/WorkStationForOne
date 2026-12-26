import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import type { TaskPatch } from '@shared/ipc'
import { TASK_DRAG_TYPE } from '../../lib/dnd'
import type { Task } from '../../types'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import { repeatLabel } from '../../lib/repeat'
import { taskRowTransitionName } from '../../lib/shared-element'
import { subtaskProgress } from '../../lib/subtasks'
import { isStale, staleDays, taskDueLabel } from '../../lib/todo'
import { CheckIcon } from '../Glyphs'
import { TaskAgentBadge } from '../TaskAgentBadge'
import { TaskEditor } from './TaskEditor'

const PRIORITY_LABEL: Record<1 | 2 | 3, string> = { 1: '高', 2: '中', 3: '低' }

interface TaskItemProps {
  task: Task
  /** 全部任务：算出这条任务的子任务进度并交给详情编辑 */
  tasks: Task[]
  today: string
  lists: string[]
  expanded: boolean
  pending?: boolean
  highlight?: boolean
  /** 仅共享元素转场目标临时使用；普通列表名称按组件实例隔离。 */
  sharedTransitionName?: string
  detailTransitionName?: string
  returningTransitionName?: string
  onToggle: () => void
  onExpand: (source: HTMLElement | null) => void
  onSave: (patch: TaskPatch) => void
  onDelete: () => void
  onCollapse: () => void
  onAddSubtask: (title: string) => void
  onToggleSubtask: (id: string) => void
  onHandoff: (input: { patch: TaskPatch; prompt: string }) => Promise<void>
}

export function TaskItem({
  task,
  tasks,
  today,
  lists,
  expanded,
  pending = false,
  highlight = false,
  sharedTransitionName,
  detailTransitionName,
  returningTransitionName,
  onToggle,
  onExpand,
  onSave,
  onDelete,
  onCollapse,
  onAddSubtask,
  onToggleSubtask,
  onHandoff
}: TaskItemProps) {
  const instanceId = useId()
  const reduceMotion = motionDisabled()
  const due = taskDueLabel(task, today)
  const overdue = Boolean(task.dueDate && task.dueDate < today && !task.done)
  // 挂了很久又一直没有截止日期提醒的任务：给一个「N 天未动」的小标记
  const stale = isStale(task, today)
  const staleAge = stale ? staleDays(task, today) : 0
  const progress = subtaskProgress(tasks, task.id)
  const priority = task.priority ?? 0
  const editorId = `todo-edit-${task.id}`
  const wasDone = useRef(task.done)
  const [celebrate, setCelebrate] = useState(false)
  const [dragging, setDragging] = useState(false)

  // 只庆祝本回合从未完成变成完成；过滤/重挂载已完成任务不再闪一次。
  useEffect(() => {
    const previous = wasDone.current
    wasDone.current = task.done
    if (!task.done) setCelebrate(false)
    if (previous || !task.done) return
    setCelebrate(true)
    const timer = window.setTimeout(() => setCelebrate(false), 680)
    return () => window.clearTimeout(timer)
  }, [task.done])

  return (
    <div
      className={`w1-todorowwrap${task.done ? ' done' : ''}${highlight ? ' landing' : ''}${
        celebrate ? ' celebrate' : ''
      }${dragging ? ' dragging' : ''}`}
      role="listitem"
      style={{
        viewTransitionName: taskRowTransitionName(instanceId, task.id, sharedTransitionName)
      }}
      data-task-id={task.id}
      data-pending={pending ? 'true' : undefined}
      aria-busy={pending || undefined}
      data-dragging={dragging ? 'true' : undefined}
    >
      <div className="w1-todorowmain">
        <span
          className="w1-tododrag"
          draggable={!pending}
          title={pending ? '保存中' : '拖到清单或时间轴改期'}
          aria-hidden="true"
          onDragStart={(event) => {
            if (pending) {
              event.preventDefault()
              return
            }
            event.dataTransfer.setData(TASK_DRAG_TYPE, task.id)
            event.dataTransfer.effectAllowed = 'move'
            setDragging(true)
          }}
          onDragEnd={() => setDragging(false)}
        >
          ⋮⋮
        </span>
        <button
          className={`w1-todocb${task.done ? ' on' : ''}`}
          type="button"
          role="checkbox"
          aria-checked={task.done}
          aria-label={`${task.title} · ${task.done ? '标记未完成' : '完成'}`}
          disabled={expanded || pending}
          title={pending ? '保存中' : expanded ? '先保存或收起编辑区' : undefined}
          onClick={onToggle}
        >
          {task.done ? <CheckIcon width={9} height={9} /> : null}
        </button>

        <button
          className="w1-todobody"
          type="button"
          id={`todo-row-${task.id}`}
          aria-expanded={expanded}
          aria-controls={expanded ? editorId : undefined}
          disabled={pending}
          onClick={(event) =>
            onExpand(event.currentTarget.querySelector<HTMLElement>('.w1-todotitletext'))
          }
        >
          <span
            className="w1-todotitletext"
            style={
              returningTransitionName ? { viewTransitionName: returningTransitionName } : undefined
            }
          >
            {task.title}
          </span>
          {task.list ? <span className="w1-todolisttag">#{task.list}</span> : null}
          {priority ? (
            <span className={`w1-todopri p${priority}`}>{PRIORITY_LABEL[priority]}</span>
          ) : null}
          {task.tag ? (
            <span className={`w1-tag${task.tone ? ` ${task.tone}` : ''}`}>{task.tag}</span>
          ) : null}
          {progress.total > 0 ? (
            <span className="w1-todosubcount">
              {progress.done}/{progress.total}
            </span>
          ) : null}
          {task.repeat ? <span className="w1-todorepeat">{repeatLabel(task.repeat)}</span> : null}
          {task.notes ? <span className="w1-todonote">备注</span> : null}
          {stale ? (
            <span className="w1-todostale" title={`创建于 ${staleAge} 天前，仍没完成`}>
              {staleAge} 天未动
            </span>
          ) : null}
        </button>

        <span className="w1-todorowtail">
          <TaskAgentBadge taskId={task.id} />
          <span
            className={`w1-tododue${overdue ? ' overdue' : task.dueDate === today ? ' today' : ''}`}
          >
            {due ?? ''}
          </span>
        </span>
      </div>

      <AnimatePresence initial={false}>
        {expanded ? (
          <m.div
            key="editor"
            id={editorId}
            className="w1-todoeditorwrap"
            initial={reduceMotion ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={reduceMotion ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : DURATION.reveal, ease: EASE_OUT }}
          >
            <div className="w1-todoeditorinner">
              <TaskEditor
                task={task}
                transitionName={detailTransitionName}
                tasks={tasks}
                lists={lists}
                today={today}
                onSave={onSave}
                onDelete={onDelete}
                onClose={onCollapse}
                onAddSubtask={onAddSubtask}
                onToggleSubtask={onToggleSubtask}
                onHandoff={onHandoff}
              />
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
