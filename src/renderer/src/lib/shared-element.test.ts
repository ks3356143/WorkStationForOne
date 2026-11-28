import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createSharedTransitionTracker,
  sharedElementName,
  taskBoardCursor,
  sharedTransitionAvailable,
  taskRowTransitionName,
  withSharedElementTransition
} from './shared-element'

describe('sharedElementName', () => {
  it('生成带种类前缀且可直接用作 CSS 标识符的稳定名称', () => {
    expect(sharedElementName('task', 'abc-123')).toBe('wsfo-task-abc-123')
    expect(sharedElementName('note', 'abc-123')).toBe('wsfo-note-abc-123')
    expect(sharedElementName('task', '123')).toBe('wsfo-task-123')
    expect(sharedElementName('task', 'abc-123')).toBe('wsfo-task-abc-123')
  })

  it('替换非法字符，并让替换后的字符与原始下划线序列保持唯一', () => {
    const name = sharedElementName('note', '12 /任务?')
    expect(name).toBe('wsfo-note-12_20__2f__4efb__52a1__3f_')
    expect(name).toMatch(/^wsfo-note-[a-z0-9_-]+$/)
    expect(sharedElementName('note', 'a/b')).not.toBe(sharedElementName('note', 'a?b'))
    expect(sharedElementName('note', 'a/b')).not.toBe(sharedElementName('note', 'a_2f_b'))
    expect(sharedElementName('note', ' ')).not.toBe(sharedElementName('note', '_20_'))
  })
})

describe('taskRowTransitionName', () => {
  it('共享转场名称优先于实例永久名称', () => {
    expect(taskRowTransitionName(':r1:', 'abc-123', 'wsfo-task-abc-123')).toBe('wsfo-task-abc-123')
  })

  it('按实例生成合法且唯一的 task-<实例>-<id> 名称', () => {
    expect(taskRowTransitionName('list:one', 'abc-123')).toBe('task-list_3a_one-abc-123')
    expect(taskRowTransitionName('list:one', 'abc-123')).toMatch(/^task-[a-z0-9_-]+-abc-123$/)
    expect(taskRowTransitionName('list:one', 'abc-123')).not.toBe(
      taskRowTransitionName('list/two', 'abc-123')
    )
    expect(taskRowTransitionName('list:one', 'abc-123')).not.toBe(
      taskRowTransitionName('list_3a_one', 'abc-123')
    )
  })
})

describe('taskBoardCursor', () => {
  it('周任务从最近看板读取实际浏览的周起点，而不是任务日期', () => {
    const closest = vi.fn(() => ({ dataset: { weekStart: '2026-12-07' } }))
    const source = { closest } as unknown as HTMLElement

    expect(taskBoardCursor(source, 'week')).toBe('2026-12-07')
    expect(closest).toHaveBeenCalledWith('[data-week-start],[data-month-cursor]')
  })

  it('月任务从最近看板读取实际浏览的月份', () => {
    const closest = vi.fn(() => ({ dataset: { monthCursor: '2026-12' } }))
    const source = { closest } as unknown as HTMLElement

    expect(taskBoardCursor(source, 'month')).toBe('2026-12')
  })

  it('缺少看板游标时不伪造任务日期', () => {
    const source = { closest: vi.fn(() => null) } as unknown as HTMLElement

    expect(taskBoardCursor(source, 'week')).toBeNull()
    expect(taskBoardCursor(source, 'month')).toBeNull()
  })
})

function sourceElement(): HTMLElement {
  return { style: { viewTransitionName: '' } } as HTMLElement
}

function deferred() {
  let resolve!: () => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function installTransitionEnv(options: {
  hasApi?: boolean
  reducedMotion?: boolean
  motionOff?: boolean
  startViewTransition?: (update: () => void) => unknown
}) {
  vi.stubGlobal('document', {
    startViewTransition: options.hasApi === false ? undefined : options.startViewTransition,
    querySelector: () => (options.motionOff ? {} : null)
  })
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: options.reducedMotion === true })
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('sharedTransitionAvailable', () => {
  it('API 可用且未关闭动效时启用', () => {
    installTransitionEnv({
      hasApi: true,
      reducedMotion: false,
      motionOff: false,
      startViewTransition: () => {
        throw new Error('可用性检查不应启动转场')
      }
    })

    expect(sharedTransitionAvailable()).toBe(true)
  })

  it.each([
    { label: 'API 缺失', hasApi: false, reducedMotion: false, motionOff: false },
    { label: '系统减少动效', hasApi: true, reducedMotion: true, motionOff: false },
    { label: '应用关闭动效', hasApi: true, reducedMotion: false, motionOff: true }
  ])('$label 时禁用共享元素外层退场', (env) => {
    installTransitionEnv(env)

    expect(sharedTransitionAvailable()).toBe(false)
  })
})

describe('createSharedTransitionTracker', () => {
  it('同一 id 连续转场时，旧 finished 不能清掉新代次', () => {
    const tracker = createSharedTransitionTracker()
    const first = tracker.start('same-id')
    const second = tracker.start('same-id')

    expect(second).toBe(first + 1)
    expect(tracker.clear(first)).toBe(false)
    expect(tracker.clear(second)).toBe(true)
    expect(tracker.clear(second)).toBe(false)
  })
})

describe('withSharedElementTransition', () => {
  it('旧快照保留临时名，update 回调先清名，finished 后再兜底清理', async () => {
    const source = sourceElement()
    const finished = deferred()
    let snapshotName = ''
    let updates = 0
    const transition = { ready: Promise.resolve(), finished: finished.promise }
    installTransitionEnv({
      startViewTransition: (update) => {
        snapshotName = source.style.viewTransitionName
        update()
        return transition
      }
    })

    const result = withSharedElementTransition(source, 'wsfo-task-one', () => {
      expect(source.style.viewTransitionName).toBe('')
      updates += 1
    })

    expect(result).toBe(transition)
    expect(snapshotName).toBe('wsfo-task-one')
    expect(updates).toBe(1)
    expect(source.style.viewTransitionName).toBe('')
    source.style.viewTransitionName = 'stale-name'
    finished.resolve()
    await finished.promise
    expect(source.style.viewTransitionName).toBe('')
  })

  it.each([
    { label: 'API 缺失', hasApi: false, reducedMotion: false, motionOff: false },
    { label: '系统减少动效', hasApi: true, reducedMotion: true, motionOff: false },
    { label: '应用关闭动效', hasApi: true, reducedMotion: false, motionOff: true }
  ])('$label 时直接更新并清理临时名', (env) => {
    const source = sourceElement()
    installTransitionEnv(env)
    let updates = 0

    withSharedElementTransition(source, 'wsfo-note-one', () => {
      updates += 1
    })

    expect(updates).toBe(1)
    expect(source.style.viewTransitionName).toBe('')
  })

  it('源元素失效时直接更新', () => {
    installTransitionEnv({
      startViewTransition: () => {
        throw new Error('源元素失效时不应启动转场')
      }
    })
    let updates = 0

    withSharedElementTransition(null, 'wsfo-note-missing', () => {
      updates += 1
    })

    expect(updates).toBe(1)
  })

  it('连续转场打断时的 AbortError 不冒泡', async () => {
    const source = sourceElement()
    const first = deferred()
    const second = deferred()
    let calls = 0
    installTransitionEnv({
      startViewTransition: (update) => {
        update()
        calls += 1
        if (calls === 1) return { ready: Promise.resolve(), finished: first.promise }
        first.reject(new DOMException(' interrupted', 'AbortError'))
        return { ready: Promise.resolve(), finished: second.promise }
      }
    })
    let updates = 0

    withSharedElementTransition(source, 'wsfo-task-one', () => {
      updates += 1
    })
    withSharedElementTransition(source, 'wsfo-task-two', () => {
      updates += 1
    })
    second.resolve()
    await second.promise

    expect(updates).toBe(2)
    expect(source.style.viewTransitionName).toBe('')
  })

  it('旧转场延迟清理时不会抹掉新转场的临时名', async () => {
    const source = sourceElement()
    const first = deferred()
    const second = deferred()
    const updates: Array<() => void> = []
    installTransitionEnv({
      startViewTransition: (update) => {
        updates.push(update)
        return {
          ready: Promise.resolve(),
          finished: updates.length === 1 ? first.promise : second.promise
        }
      }
    })
    let applied = 0

    withSharedElementTransition(source, 'wsfo-task-one', () => {
      applied += 1
    })
    withSharedElementTransition(source, 'wsfo-task-one', () => {
      applied += 1
    })
    first.reject(new DOMException('interrupted', 'AbortError'))
    await first.promise.catch(() => {})

    expect(source.style.viewTransitionName).toBe('wsfo-task-one')
    updates[1]?.()
    second.resolve()
    await second.promise
    expect(applied).toBe(1)
    expect(source.style.viewTransitionName).toBe('')
  })
})
