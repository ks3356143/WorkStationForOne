import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dateKey } from '../../../shared/date-key'
import type { TaskRecord } from '../../../shared/ipc'
import { createInitialData } from '../data/mock'
import { bindReminderPersistence, useWorkstation } from '../store/useWorkstation'
import { hydrateReminderMutes, hydrateTasks, refreshTasks, type HydrateDeps } from './persistence'

function deps(overrides: Partial<HydrateDeps> = {}): HydrateDeps {
  let stored: TaskRecord[] = []
  return {
    list: vi.fn(() => Promise.resolve(stored)),
    bootstrap: vi.fn(async (tasks) => {
      stored = tasks
    }),
    setDone: vi.fn().mockResolvedValue(undefined),
    applySchedule: vi.fn().mockResolvedValue(undefined),
    create: vi.fn().mockResolvedValue({ id: 'saved', title: '任务', time: '—', done: false }),
    update: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    restore: vi.fn().mockResolvedValue(undefined),
    renameList: vi.fn().mockResolvedValue(undefined),
    ...overrides
  }
}

beforeEach(() => {
  useWorkstation.setState(createInitialData())
  bindReminderPersistence(null)
})

describe('hydrateReminderMutes', () => {
  const bridge = (overrides: Record<string, unknown> = {}) => ({
    muted: vi.fn().mockResolvedValue(['t1']),
    mute: vi.fn().mockResolvedValue(undefined),
    unmute: vi.fn().mockResolvedValue(undefined),
    unmuteDay: vi.fn().mockResolvedValue(undefined),
    ...overrides
  })

  it('读取当天静音并绑定写回', async () => {
    const deps = bridge()
    await hydrateReminderMutes(deps)

    expect(useWorkstation.getState().reminderMutes).toEqual({
      day: dateKey(),
      taskIds: ['t1']
    })
    useWorkstation.getState().muteReminder('t2', dateKey())
    expect(deps.mute).toHaveBeenCalledWith('t2', dateKey())
  })

  it('没有 preload 桥时回到空静音', async () => {
    useWorkstation.setState({ reminderMutes: { day: '2026-11-03', taskIds: ['old'] } })
    await hydrateReminderMutes(undefined)

    expect(useWorkstation.getState().reminderMutes).toEqual({
      day: dateKey(),
      taskIds: []
    })
  })

  it('读取失败时不让界面卡住', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await hydrateReminderMutes(bridge({ muted: vi.fn().mockRejectedValue(new Error('db locked')) }))

    expect(useWorkstation.getState().reminderMutes).toEqual({
      day: dateKey(),
      taskIds: []
    })
    spy.mockRestore()
  })
})

describe('hydrateTasks', () => {
  it('数据库为空时写入种子任务', async () => {
    let stored: TaskRecord[] = []
    const d = deps({
      list: vi.fn(() => Promise.resolve(stored)),
      bootstrap: vi.fn(async (tasks) => {
        stored = tasks
      })
    })
    await hydrateTasks(d)

    expect(d.bootstrap).toHaveBeenCalled()
    expect(useWorkstation.getState().tasks).toHaveLength(8)
  })

  it('任务被全部软删后重启不复活种子', async () => {
    // 库里仍有软删行，bootstrap 会跳过写入，list 返回空。
    const d = deps({
      list: vi.fn().mockResolvedValue([]),
      bootstrap: vi.fn().mockResolvedValue(undefined)
    })
    await hydrateTasks(d)

    expect(d.bootstrap).toHaveBeenCalled()
    expect(useWorkstation.getState().tasks).toEqual([])
  })

  it('已有数据时用数据库覆盖界面', async () => {
    const stored = [
      { id: 'x1', title: '来自数据库', time: '08:00', done: true },
      { id: 'x2', title: '第二条', time: '—', done: false, tag: '明天' }
    ]
    await hydrateTasks(deps({ list: vi.fn().mockResolvedValue(stored) }))

    expect(useWorkstation.getState().tasks).toEqual(stored)
  })

  it('没有 preload 桥时保持种子数据', async () => {
    await hydrateTasks(undefined)
    expect(useWorkstation.getState().tasks).toHaveLength(8)
  })

  it('hydrate 后勾选会写回数据库', async () => {
    const d = deps()
    await hydrateTasks(d)

    useWorkstation.getState().toggleTask('t3')

    expect(d.setDone).toHaveBeenCalledWith('t3', true)
  })

  it('hydrate 后新增任务写库并替换为数据库 id', async () => {
    const saved = { id: 'saved', title: '买牛奶', time: '—', done: false, notes: '', priority: 0 }
    const d = deps({ create: vi.fn().mockResolvedValue(saved) })
    await hydrateTasks(d)

    useWorkstation.getState().addTask({ title: '买牛奶' })

    expect(d.create).toHaveBeenCalledWith({ title: '买牛奶' })
    expect(useWorkstation.getState().tasks[0].title).toBe('买牛奶')
    await vi.waitFor(() => expect(useWorkstation.getState().tasks[0].id).toBe('saved'))
  })

  it('hydrate 后更新与删除会写库', async () => {
    const d = deps()
    await hydrateTasks(d)

    useWorkstation.getState().updateTask('t3', { title: '线代第 4 章' })
    expect(d.update).toHaveBeenCalledWith('t3', { title: '线代第 4 章' })

    useWorkstation.getState().removeTask('t3')
    expect(d.remove).toHaveBeenCalledWith('t3')
    expect(useWorkstation.getState().tasks.some((task) => task.id === 't3')).toBe(false)
  })

  it('新增写库失败时移除幽灵行并记录错误', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const d = deps({ create: vi.fn().mockRejectedValue(new Error('disk full')) })
    await hydrateTasks(d)

    useWorkstation.getState().addTask({ title: '离线任务' })
    await vi.waitFor(() => expect(spy).toHaveBeenCalled())

    expect(useWorkstation.getState().tasks.some((task) => task.title === '离线任务')).toBe(false)
    spy.mockRestore()
  })

  it('外部新增后刷新会用库内容覆盖界面', async () => {
    await hydrateTasks(deps())
    const stored = [{ id: 'x9', title: '来自捕获窗', time: '—', done: false }]

    await refreshTasks({ list: vi.fn().mockResolvedValue(stored) })

    expect(useWorkstation.getState().tasks).toEqual(stored)
  })

  it('创建待落库时刷新不丢临时任务，保存后替换为数据库记录', async () => {
    let resolveCreate!: (task: TaskRecord) => void
    const d = deps({
      create: vi.fn(
        () =>
          new Promise<TaskRecord>((resolve) => {
            resolveCreate = resolve
          })
      )
    })
    await hydrateTasks(d)
    useWorkstation.getState().addTask({ title: '创建中' })
    const localId = useWorkstation.getState().lastAddedTaskId
    const stored = [{ id: 'existing', title: '库内任务', time: '—', done: false }]

    await refreshTasks({ list: vi.fn().mockResolvedValue(stored) })
    expect(useWorkstation.getState().tasks.map((task) => task.id)).toEqual([localId, 'existing'])

    const saved = { id: 'saved-create', title: '创建中', time: '—', done: false }
    resolveCreate(saved)
    await vi.waitFor(() => expect(useWorkstation.getState().pendingCreateIds.size).toBe(0))
    expect(useWorkstation.getState().tasks.map((task) => task.id)).toEqual([
      'saved-create',
      'existing'
    ])
  })

  it('刷新失败时保留当前任务', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await hydrateTasks(deps())
    const before = useWorkstation.getState().tasks

    await refreshTasks({ list: vi.fn().mockRejectedValue(new Error('db locked')) })

    expect(useWorkstation.getState().tasks).toEqual(before)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('读库失败时保留种子数据并记录错误', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await hydrateTasks(deps({ list: vi.fn().mockRejectedValue(new Error('db locked')) }))

    expect(useWorkstation.getState().tasks).toHaveLength(8)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
