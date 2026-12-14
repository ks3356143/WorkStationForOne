import type { Task, TaskScope } from '../types'
import { filterTasksByScope, groupTasksByDate, searchTasks } from './todo'
import { groupDateLabel } from './task-view-copy'

/** 三件事模式回答「今天先做哪三件」，不受搜索与当前清单限制；其次是搜索，最后才是清单口径。 */
export function selectScopedTasks(
  tasks: Task[],
  options: { today: string; threeOnly: boolean; three: Task[]; query: string; scope: TaskScope }
): Task[] {
  if (options.threeOnly) return options.three
  if (options.query.trim()) return searchTasks(tasks, options.query)
  return filterTasksByScope(tasks, options.scope, options.today)
}

export interface TaskViewGroup {
  key: string
  label: string
  tasks: Task[]
}

export function taskGroups(
  visible: Task[],
  options: { searching: boolean; scope: TaskScope; today: string }
): TaskViewGroup[] {
  if (options.searching) return [{ key: 'search', label: '', tasks: visible }]
  if (options.scope === 'upcoming') {
    return groupTasksByDate(visible).map((group) => ({
      key: group.date,
      label: groupDateLabel(group.date, options.today),
      tasks: group.tasks
    }))
  }
  return [{ key: options.scope, label: '', tasks: visible }]
}
