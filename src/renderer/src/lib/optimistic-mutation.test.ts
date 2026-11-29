import { describe, expect, it, vi } from 'vitest'
import { MutationCoordinator } from './optimistic-mutation'

describe('MutationCoordinator', () => {
  it('旧请求失败不得回滚后续编辑，改为数据库刷新', async () => {
    const coordinator = new MutationCoordinator()
    const rollback = vi.fn()
    const refresh = vi.fn().mockResolvedValue(undefined)
    let rejectFirst!: (error: Error) => void
    const first = coordinator
      .mutate(
        'tasks:t1',
        () =>
          new Promise<void>((_, reject) => {
            rejectFirst = reject
          }),
        { rollback, refresh }
      )
      .catch((error) => error)
    await coordinator.mutate('tasks:t1', async () => {}, { rollback, refresh })
    rejectFirst(new Error('locked'))
    expect(await first).toBeInstanceOf(Error)
    expect(rollback).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('同版本失败恢复快照并清理版本', async () => {
    const coordinator = new MutationCoordinator()
    const rollback = vi.fn()
    const refresh = vi.fn().mockResolvedValue(undefined)
    await expect(
      coordinator.mutate('tasks:t1', async () => Promise.reject(new Error('locked')), {
        rollback,
        refresh
      })
    ).rejects.toThrow('locked')
    expect(rollback).toHaveBeenCalledOnce()
    expect(refresh).not.toHaveBeenCalled()
    expect(coordinator.versions.size).toBe(0)
  })

  it('三重重叠时旧失败不得回滚更新一次编辑', async () => {
    const coordinator = new MutationCoordinator()
    const rollback = vi.fn()
    const refresh = vi.fn().mockResolvedValue(undefined)
    let rejectFirst!: (error: Error) => void
    let rejectThird!: (error: Error) => void
    const first = coordinator
      .mutate('tasks:t1', () => new Promise<void>((_, reject) => (rejectFirst = reject)), {
        rollback,
        refresh
      })
      .catch((error) => error)
    await coordinator.mutate('tasks:t1', async () => {}, { rollback, refresh })
    const third = coordinator
      .mutate('tasks:t1', () => new Promise<void>((_, reject) => (rejectThird = reject)), {
        rollback,
        refresh
      })
      .catch((error) => error)

    rejectFirst(new Error('first locked'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(rollback).not.toHaveBeenCalled()

    rejectThird(new Error('third locked'))
    expect(await third).toBeInstanceOf(Error)
    expect(await first).toBeInstanceOf(Error)
    expect(rollback).toHaveBeenCalledOnce()
  })

  it('刷新读取期间出现新编辑时丢弃旧数据库快照', async () => {
    const coordinator = new MutationCoordinator()
    const rollback = vi.fn()
    let rejectFirst!: (error: Error) => void
    let finishRead!: () => void
    let applied = 'initial'
    const first = coordinator
      .mutate('tasks:t1', () => new Promise<void>((_, reject) => (rejectFirst = reject)), {
        rollback,
        refresh: async (isCurrent) => {
          await new Promise<void>((resolve) => (finishRead = resolve))
          if (isCurrent()) applied = 'database'
        }
      })
      .catch((error) => error)
    await coordinator.mutate('tasks:t1', async () => {}, { rollback })
    rejectFirst(new Error('locked'))
    await vi.waitFor(() => expect(finishRead).toBeTypeOf('function'))
    await coordinator.mutate('tasks:t1', async () => {}, { rollback })
    finishRead()
    expect(await first).toBeInstanceOf(Error)
    expect(applied).toBe('initial')
  })

  it('没有快照回滚时同版本失败改为刷新数据库', async () => {
    const coordinator = new MutationCoordinator()
    const refresh = vi.fn().mockResolvedValue(undefined)
    await expect(
      coordinator.mutate('tasks:t1', async () => Promise.reject(new Error('locked')), { refresh })
    ).rejects.toThrow('locked')
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('旧请求失败时等待更新的在途写入完成后再读取恢复快照', async () => {
    const coordinator = new MutationCoordinator()
    const rollback = vi.fn()
    let rejectFirst!: (error: Error) => void
    let finishSecond!: () => void
    let database = 'original'
    const snapshots: string[] = []
    const first = coordinator
      .mutate('tasks:t1', () => new Promise<void>((_, reject) => (rejectFirst = reject)), {
        rollback,
        refresh: async () => {
          snapshots.push(database)
        }
      })
      .catch((error) => error)
    const second = coordinator.mutate(
      'tasks:t1',
      () => new Promise<void>((resolve) => (finishSecond = resolve)),
      { rollback }
    )

    rejectFirst(new Error('first locked'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(snapshots).toEqual([])

    database = 'newer write'
    finishSecond()
    await second
    await vi.waitFor(() => expect(snapshots).toEqual(['newer write']))
    expect(await first).toBeInstanceOf(Error)
    expect(rollback).not.toHaveBeenCalled()
  })

  it('pending create 可查询并在结束后清理', () => {
    const coordinator = new MutationCoordinator()
    coordinator.beginCreate('local-1')
    expect(coordinator.isPending('local-1')).toBe(true)
    coordinator.finishCreate('local-1')
    expect(coordinator.isPending('local-1')).toBe(false)
  })
})
