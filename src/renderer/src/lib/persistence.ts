import {
  bindReminderPersistence,
  bindTaskPersistence,
  replaceTasks,
  useWorkstation
} from '../store/useWorkstation'
import { dateKey } from '../../../shared/date-key'
import type { ReminderApi, TaskDraft, TaskPatch, TaskRecord } from '../../../shared/ipc'
import type { Task } from '../types'
import { registerDomainRefresher } from '../store/domain-refresh'

export interface HydrateDeps {
  list: () => Promise<TaskRecord[]>
  bootstrap: (tasks: TaskRecord[]) => Promise<void>
  setDone: (id: string, done: boolean) => Promise<TaskRecord | null>
  applySchedule: (
    changes: {
      taskId: string
      toTime: string
      toTag: string
      toDueDate?: string | null
    }[]
  ) => Promise<void>
  create: (draft: TaskDraft) => Promise<TaskRecord>
  update: (id: string, patch: TaskPatch) => Promise<void>
  remove: (id: string) => Promise<void>
  restore: (id: string) => Promise<void>
  renameList: (from: string, to: string) => Promise<void>
}

export async function hydrateTasks(deps: HydrateDeps | undefined = bridgeTasks()): Promise<void> {
  if (!deps) {
    // 没有 preload 桥（浏览器调试或缺桥）时也要结束占位态，否则界面永远停在骨架
    useWorkstation.setState({ tasksReady: true })
    return
  }

  bindTaskPersistence({
    setDone: deps.setDone,
    applySchedule: deps.applySchedule,
    create: deps.create,
    update: deps.update,
    remove: deps.remove,
    restore: deps.restore,
    renameList: deps.renameList
  })

  try {
    const initial = useWorkstation.getState().tasks
    const stored = await deps.list()

    if (stored.length === 0) {
      await deps.bootstrap(initial)
      // bootstrap 可能因为库里还有软删行而跳过写入；界面必须回到库的真实状态，
      // 否则删光任务后重启会把内存种子当成"还在"的任务显示出来。
      replaceTasks(await deps.list())
      return
    }

    replaceTasks(stored satisfies Task[])
  } catch (error) {
    console.error('[persistence] 任务读取失败，使用内存种子数据', error)
  } finally {
    // 失败也算结束：卡在占位态比显示种子更糟
    useWorkstation.setState({ tasksReady: true })
  }
}

/** 捕获窗等外部写入后重新拉取任务，广播到达时调用。 */
export async function refreshTasks(
  deps: Pick<HydrateDeps, 'list'> | undefined = bridgeTasks(),
  isCurrent?: () => boolean
): Promise<void> {
  if (!deps) return
  try {
    const tasks = await deps.list()
    if (isCurrent && !isCurrent()) return
    replaceTasks(tasks)
  } catch (error) {
    console.error('[persistence] 任务刷新失败', error)
  }
}

registerDomainRefresher('tasks', (isCurrent) => refreshTasks(undefined, isCurrent))

export async function hydrateReminderMutes(
  deps: ReminderApi | undefined = bridgeReminders()
): Promise<void> {
  const day = dateKey()
  if (!deps) {
    bindReminderPersistence(null)
    useWorkstation.setState({ reminderMutes: { day, taskIds: [] } })
    return
  }
  bindReminderPersistence({
    mute: deps.mute,
    unmute: deps.unmute,
    unmuteDay: deps.unmuteDay
  })
  try {
    useWorkstation.setState({ reminderMutes: { day, taskIds: await deps.muted(day) } })
  } catch (error) {
    console.error('[persistence] 提醒静音读取失败', error)
    useWorkstation.setState({ reminderMutes: { day, taskIds: [] } })
  }
}

function bridgeTasks(): HydrateDeps | undefined {
  return typeof window === 'undefined' ? undefined : window.ws?.tasks
}

function bridgeReminders(): ReminderApi | undefined {
  return typeof window === 'undefined' ? undefined : window.ws?.reminders
}
