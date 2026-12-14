import type { TaskPatch } from '@shared/ipc'
import type { Task } from '../types'

/** 顺延：计划日一律改到目标日；截止日在截止线或更早时也改到目标日。 */
export function carryOverPatch(task: Task, cutoff: string, target: string): TaskPatch | null {
  if (task.done) return null
  const due = Boolean(task.dueDate && task.dueDate <= cutoff)
  const planned = Boolean(task.plannedFor && task.plannedFor <= cutoff)
  if (!due && !planned) return null
  return {
    ...(due ? { dueDate: target } : {}),
    plannedFor: target
  }
}

/** 选中项里真正能顺延的：按给定的任务数据算，算不出 patch 的直接不返回。 */
export function carryCandidates(
  tasks: Task[],
  selectedIds: string[],
  cutoff: string,
  target: string
): { id: string; patch: TaskPatch }[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const result: { id: string; patch: TaskPatch }[] = []
  for (const id of selectedIds) {
    const task = byId.get(id)
    if (!task) continue
    const patch = carryOverPatch(task, cutoff, target)
    if (patch) result.push({ id, patch })
  }
  return result
}
