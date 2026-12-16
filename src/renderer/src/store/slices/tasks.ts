import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import type { TaskDraft, TaskPatch } from '@shared/ipc'
import type { Task } from '../../types'
import {
  mutations,
  persistence,
  upsertCreated,
  refreshDomain,
  setCreatePending,
  reportPersistenceError,
  nextTaskId
} from '../internals'
export interface TasksActions {
  toggleTask: (taskId: string) => void
  addTask: (draft: TaskDraft) => void
  addSubtask: (parentId: string, title: string) => void
  updateTask: (taskId: string, patch: TaskPatch) => Promise<boolean>
  removeTask: (taskId: string) => void
  restoreTask: (task: Task, index: number) => Promise<boolean>
  renameTaskList: (from: string, to: string) => void
  undoRemoveTask: () => void
  clearLastAddedTask: () => void
}
export const createTasksSlice: StateCreator<WorkstationState, [], [], TasksActions> = (
  set,
  get
) => ({
  toggleTask: (taskId) => {
    if (mutations.isPending(taskId)) return
    const task = get().tasks.find((item) => item.id === taskId)
    if (!task) return
    const done = !task.done
    set((state) => ({
      tasks: state.tasks.map((item) =>
        item.id === taskId ? { ...item, done, completedAt: done ? Date.now() : undefined } : item
      )
    }))
    const taskPersistence = persistence
    if (!taskPersistence) return
    void mutations
      .mutate(
        `tasks:${taskId}`,
        async () => {
          const next = await taskPersistence.setDone(taskId, done)
          // 重复任务完成时会带回新生成的下一条；已完成任务原样返回自身，不能再追加一次
          if (next && next.id !== taskId) set((state) => ({ tasks: [...state.tasks, next] }))
        },
        {
          rollback: () =>
            set((state) => ({
              tasks: state.tasks.map((item) => (item.id === taskId ? task : item))
            })),
          refresh: () => refreshDomain('tasks')
        }
      )
      .catch(reportPersistenceError)
  },

  addTask: (draft) => {
    const title = draft.title.trim()
    if (!title) return
    const local: Task = {
      id: nextTaskId(),
      title,
      time: draft.time ?? '—',
      done: false,
      notes: draft.notes ?? '',
      priority: draft.priority ?? 0,
      ...(draft.tag ? { tag: draft.tag } : {}),
      ...(draft.tone ? { tone: draft.tone } : {}),
      ...(draft.dueDate ? { dueDate: draft.dueDate } : {}),
      ...(draft.list ? { list: draft.list } : {}),
      ...(draft.plannedFor ? { plannedFor: draft.plannedFor } : {}),
      ...(draft.estimateMinutes ? { estimateMinutes: draft.estimateMinutes } : {})
    }
    set((state) => ({ tasks: [local, ...state.tasks], lastAddedTaskId: local.id }))

    if (!persistence) return
    setCreatePending(local.id, true)
    void persistence
      .create({ ...draft, title })
      .then((saved) => {
        set((state) => ({
          tasks: upsertCreated(state.tasks, local.id, saved),
          lastAddedTaskId: state.lastAddedTaskId === local.id ? saved.id : state.lastAddedTaskId
        }))
      })
      .catch((error) => {
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== local.id),
          lastAddedTaskId: state.lastAddedTaskId === local.id ? null : state.lastAddedTaskId
        }))
        reportPersistenceError(error)
      })
      .finally(() => setCreatePending(local.id, false))
  },

  addSubtask: (parentId, title) => {
    const trimmed = title.trim()
    if (!trimmed) return
    const local: Task = {
      id: nextTaskId(),
      title: trimmed,
      time: '—',
      done: false,
      notes: '',
      priority: 0,
      parentId
    }
    set((state) => ({ tasks: [...state.tasks, local] }))
    if (!persistence) return
    setCreatePending(local.id, true)
    void persistence
      .create({ title: trimmed, parentId })
      .then((saved) =>
        set((state) => ({
          tasks: upsertCreated(state.tasks, local.id, saved)
        }))
      )
      .catch((error) => {
        set((state) => ({ tasks: state.tasks.filter((task) => task.id !== local.id) }))
        reportPersistenceError(error)
      })
      .finally(() => setCreatePending(local.id, false))
  },

  updateTask: (taskId, patch) => {
    if (mutations.isPending(taskId)) return Promise.resolve(false)
    const previous = get().tasks.find((task) => task.id === taskId)
    if (!previous) return Promise.resolve(false)
    const next: TaskPatch = { ...patch }
    if (next.title !== undefined) {
      const title = next.title.trim()
      if (!title) return Promise.resolve(false)
      next.title = title
    }
    if (Object.keys(next).length === 0) return Promise.resolve(false)

    set((state) => ({
      tasks: state.tasks.map((task) => {
        if (task.id !== taskId) return task
        const updated: Task = { ...task }
        if (next.title !== undefined) updated.title = next.title
        if (next.time !== undefined) updated.time = next.time
        if (next.notes !== undefined) updated.notes = next.notes
        if (next.priority !== undefined) updated.priority = next.priority
        if (next.tag === null) delete updated.tag
        else if (next.tag !== undefined) updated.tag = next.tag
        if (next.tone === null) delete updated.tone
        else if (next.tone !== undefined) updated.tone = next.tone
        if (next.dueDate === null) delete updated.dueDate
        else if (next.dueDate !== undefined) updated.dueDate = next.dueDate
        if (next.list === null) delete updated.list
        else if (next.list !== undefined) updated.list = next.list
        if (next.plannedFor === null) delete updated.plannedFor
        else if (next.plannedFor !== undefined) updated.plannedFor = next.plannedFor
        if (next.estimateMinutes !== undefined) updated.estimateMinutes = next.estimateMinutes
        if (next.repeat === null) delete updated.repeat
        else if (next.repeat !== undefined) updated.repeat = next.repeat
        return updated
      })
    }))
    const taskPersistence = persistence
    if (!taskPersistence) return Promise.resolve(true)
    return mutations
      .mutate(`tasks:${taskId}`, () => taskPersistence.update(taskId, next), {
        rollback: () =>
          set((state) => ({
            tasks: state.tasks.map((task) => (task.id === taskId ? previous : task))
          })),
        refresh: () => refreshDomain('tasks')
      })
      .then(() => true)
      .catch((error) => {
        reportPersistenceError(error)
        return false
      })
  },

  removeTask: (taskId) => {
    if (mutations.isPending(taskId)) return
    // 记住被删任务及其位置，撤销时原位放回。
    const state = get()
    const index = state.tasks.findIndex((task) => task.id === taskId)
    const task = index >= 0 ? state.tasks[index] : undefined
    if (!task) return
    const previousLastRemoved = state.lastRemovedTask
    set((current) => ({
      tasks: current.tasks.filter((item) => item.id !== taskId),
      lastAddedTaskId: current.lastAddedTaskId === taskId ? null : current.lastAddedTaskId,
      lastRemovedTask: { task, index }
    }))
    const taskPersistence = persistence
    if (!taskPersistence) return
    void mutations
      .mutate(`tasks:${taskId}`, () => taskPersistence.remove(taskId), {
        rollback: () =>
          set((current) => {
            if (current.tasks.some((item) => item.id === taskId)) return {}
            const tasks = [...current.tasks]
            tasks.splice(Math.min(Math.max(index, 0), tasks.length), 0, task)
            return { tasks, lastRemovedTask: previousLastRemoved }
          }),
        refresh: () => refreshDomain('tasks')
      })
      .catch(reportPersistenceError)
  },

  restoreTask: async (task, index) => {
    if (mutations.isPending(task.id)) return false
    if (get().tasks.some((item) => item.id === task.id)) return false
    set((state) => {
      const tasks = [...state.tasks]
      tasks.splice(Math.min(Math.max(index, 0), tasks.length), 0, task)
      return { tasks }
    })
    const taskPersistence = persistence
    if (!taskPersistence) return true
    return mutations
      .mutate(`tasks:${task.id}`, () => taskPersistence.restore(task.id), {
        rollback: () =>
          set((state) => ({ tasks: state.tasks.filter((item) => item.id !== task.id) })),
        refresh: () => refreshDomain('tasks')
      })
      .then(() => true)
      .catch((error) => {
        reportPersistenceError(error)
        return false
      })
  },

  renameTaskList: (from, to) => {
    const next = to.trim()
    if (!next || next === from) return
    set((state) => ({
      tasks: state.tasks.map((task) => (task.list === from ? { ...task, list: next } : task)),
      // 正停在这个清单上时跟着切过去，否则右侧会突然空掉
      taskScope: state.taskScope === `list:${from}` ? (`list:${next}` as const) : state.taskScope
    }))
    const taskPersistence = persistence
    if (!taskPersistence) return
    void mutations
      .mutate(`tasks:list:${from}`, () => taskPersistence.renameList(from, next), {
        rollback: () =>
          set((state) => ({
            tasks: state.tasks.map((task) => (task.list === next ? { ...task, list: from } : task)),
            taskScope:
              state.taskScope === `list:${next}` ? (`list:${from}` as const) : state.taskScope
          })),
        refresh: () => refreshDomain('tasks')
      })
      .catch(reportPersistenceError)
  },

  undoRemoveTask: () => {
    const removed = get().lastRemovedTask
    if (!removed) return
    void get()
      .restoreTask(removed.task, removed.index)
      .then((restored) => {
        if (!restored) return
        set((state) =>
          state.lastRemovedTask?.task.id === removed.task.id ? { lastRemovedTask: null } : {}
        )
      })
  },

  clearLastAddedTask: () => set({ lastAddedTaskId: null })
})
