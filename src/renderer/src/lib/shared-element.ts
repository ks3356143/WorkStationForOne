import { motionDisabled } from './motion'
import { withViewTransition } from './view-transition'

export type SharedElementKind = 'task' | 'note'
export type TaskBoardMode = 'week' | 'month'

export interface TaskBoardReturnSource {
  taskId: string
  mode: TaskBoardMode
  /** 任务打开时看板实际浏览的周起点 / 月份，不随任务自身日期变化。 */
  cursor: string
}

/** 从被点击任务最近的看板读取真实游标，避免 backlog 或跨月补位任务返回错位置。 */
export function taskBoardCursor(source: HTMLElement, mode: TaskBoardMode): string | null {
  const board = source.closest<HTMLElement>('[data-week-start],[data-month-cursor]')
  if (!board) return null
  const cursor = mode === 'week' ? board.dataset.weekStart : board.dataset.monthCursor
  return cursor?.trim() || null
}

export interface SharedTransitionTracker {
  start: (id: string) => number
  clear: (token: number) => boolean
}

/** 共享元素转场期间，NotesView 才能用 AnimatePresence 延迟详情卸载。 */
export function sharedTransitionAvailable(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof document.startViewTransition === 'function' &&
    !motionDisabled()
  )
}

/** 用递增代次区分同一 id 的连续转场，旧 finished 不能清掉新状态。 */
export function createSharedTransitionTracker(): SharedTransitionTracker {
  let currentId: string | null = null
  let token = 0
  return {
    start(id) {
      token += 1
      currentId = id
      return token
    },
    clear(candidate) {
      if (currentId === null || candidate !== token) return false
      currentId = null
      return true
    }
  }
}

const sharedElementOwners = new WeakMap<HTMLElement, symbol>()

function encodeTransitionSegment(value: string): string {
  return value
    .replace(/[^a-z0-9-]/gi, (char) => {
      const code = char.codePointAt(0)?.toString(16) ?? ''
      return `_${code}_`
    })
    .replace(/^$/, '_')
}

/** 把任意 id 编码成合法且无替换碰撞的 view-transition-name。 */
export function sharedElementName(kind: SharedElementKind, id: string): string {
  return `wsfo-${kind}-${encodeTransitionSegment(id)}`
}

/** 普通任务行按组件实例隔离永久名称，共享转场目标仍使用调用方名称。 */
export function taskRowTransitionName(
  instanceId: string,
  taskId: string,
  sharedName?: string
): string {
  return sharedName ?? `task-${encodeTransitionSegment(instanceId)}-${taskId}`
}

/** 源元素只临时持有名字；更新回调先清名，避免与目标元素重名。 */
export function withSharedElementTransition(
  source: HTMLElement | null | undefined,
  name: string,
  update: () => void
): ViewTransition | undefined {
  if (!source) {
    update()
    return
  }
  const owner = Symbol('shared-element')
  sharedElementOwners.set(source, owner)
  const clearName = () => {
    if (sharedElementOwners.get(source) !== owner) return
    source.style.viewTransitionName = ''
  }
  const releaseName = () => {
    if (sharedElementOwners.get(source) !== owner) return
    sharedElementOwners.delete(source)
    source.style.viewTransitionName = ''
  }
  source.style.viewTransitionName = name
  const transition = withViewTransition(() => {
    clearName()
    update()
  })
  if (transition) {
    void transition.finished.finally(releaseName).catch(() => {})
  } else {
    releaseName()
  }
  return transition
}
