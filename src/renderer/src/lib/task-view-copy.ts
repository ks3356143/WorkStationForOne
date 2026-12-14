import { addDaysKey } from '@shared/date-key'
import type { TaskDraft } from '@shared/ipc'
import type { TaskScope, TaskViewMode } from '../types'

export const TASK_SMART_LISTS: { scope: TaskViewMode; label: string; key: string }[] = [
  { scope: 'inbox', label: '收集箱', key: '01' },
  { scope: 'today', label: '今天', key: '02' },
  { scope: 'upcoming', label: '即将到来', key: '03' },
  { scope: 'all', label: '全部任务', key: '04' },
  { scope: 'done', label: '已完成', key: '05' }
]

export const TASK_EMPTY_LABELS: Record<TaskViewMode, string> = {
  inbox: '收集箱是空的。',
  today: '今天没有待办。享受空白。',
  upcoming: '未来还没有排期。',
  all: '还没有任务。',
  done: '还没有完成记录。'
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export function groupDateLabel(key: string, today: string): string {
  const [year, month, day] = key.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()]
  const prefix = key === addDaysKey(today, 1) ? '明天 · ' : ''
  const date = key.slice(0, 4) === today.slice(0, 4) ? key.slice(5) : key
  return `${prefix}${date} · 周${weekday}`
}

export function dueDestination(key: string | undefined, today: string): string {
  if (!key) return ''
  if (key === today) return '今天'
  if (key === addDaysKey(today, 1)) return '明天'
  return key.slice(5)
}

export function taskViewTitle(state: {
  dayFilter: string | null
  viewMode: 'list' | 'week' | 'month'
  activeList: string | undefined
  scope: TaskScope
}): string {
  if (state.dayFilter) return `${state.dayFilter.slice(5).replace('-', '.')} 的任务`
  if (state.viewMode === 'week') return '本周'
  if (state.viewMode === 'month') return '本月'
  return (
    state.activeList ?? TASK_SMART_LISTS.find((item) => item.scope === state.scope)?.label ?? '任务'
  )
}

export function addedTaskNotice(draft: TaskDraft, today: string): string {
  const destination =
    [draft.list ? `#${draft.list}` : '', dueDestination(draft.dueDate, today), draft.time ?? '']
      .filter(Boolean)
      .join(' · ') || '收集箱'
  const label = draft.title.length > 24 ? `${draft.title.slice(0, 24)}…` : draft.title
  return `已添加「${label}」 · ${destination}`
}
