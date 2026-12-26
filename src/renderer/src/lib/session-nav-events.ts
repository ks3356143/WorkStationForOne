type DiffScrollListener = (sessionId: string) => void

const listeners = new Set<DiffScrollListener>()
let pendingSessionId: string | null = null

/** 请求 AgentDock 把目标会话里最后一张带改动 diff 的工具卡滚入视野。
 *  请求先暂存：从任务页切过来时 AgentDock 尚在懒加载未挂载，订阅者拿不到事件时由挂载后消费。 */
export function requestDiffScroll(sessionId: string): void {
  pendingSessionId = sessionId
  for (const listener of [...listeners]) {
    try {
      listener(sessionId)
    } catch (error) {
      console.error('[agent] diff 滚动订阅者抛错', error)
    }
  }
}

export function consumePendingDiffScroll(sessionId: string): boolean {
  if (pendingSessionId !== sessionId) return false
  pendingSessionId = null
  return true
}

export function subscribeDiffScroll(listener: DiffScrollListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
