import { browserStorage } from './theme'

const KEY = 'workstation.taskAgentSeen'
const MAX_ENTRIES = 200
type SeenMap = Record<string, string>

export function taskAgentSeenKey(taskId: string, sessionId: string): string {
  return `${taskId}\u0000${sessionId}`
}

export function readTaskAgentSeen(storage: Storage | undefined = browserStorage()): SeenMap {
  if (!storage) return {}
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      )
    )
  } catch {
    return {}
  }
}

export function markTaskAgentSeen(
  taskId: string,
  sessionId: string,
  messageId: string,
  storage: Storage | undefined = browserStorage()
): void {
  if (!storage) return
  try {
    const next = { ...readTaskAgentSeen(storage), [taskAgentSeenKey(taskId, sessionId)]: messageId }
    const entries = Object.entries(next).slice(-MAX_ENTRIES)
    storage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // 已读徽标只是视图状态，存储失败不影响业务。
  }
}

export function hasNewTaskAgentResult(
  taskId: string,
  sessionId: string,
  messageId: string | undefined,
  storage: Storage | undefined = browserStorage()
): boolean {
  return (
    Boolean(messageId) &&
    readTaskAgentSeen(storage)[taskAgentSeenKey(taskId, sessionId)] !== messageId
  )
}
