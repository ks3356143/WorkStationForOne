import { taskAgentSeenKey } from './task-agent-view'

export type TaskAgentBadgeKind = 'wait' | 'run' | 'new' | 'linked'

export interface TaskAgentBadgeEntry {
  sessionId: string
  status: 'run' | 'wait' | 'idle'
  archived?: boolean
  latestAssistantId?: string
}

export interface TaskAgentBadgeModel {
  kind: TaskAgentBadgeKind
  label: string
  sessionId: string
  count: number
  title: string
}

function withCount(base: string, count: number): string {
  return count > 1 ? `${base} ×${count}` : base
}

/** 计算任务行 / 今日格上的 Agent 关联角标：优先级 待确认 > 运行中 > 新结果 > 已关联。 */
export function taskAgentBadge(
  taskId: string,
  entries: readonly TaskAgentBadgeEntry[],
  seen: Readonly<Record<string, string>>
): TaskAgentBadgeModel | null {
  const active = entries.filter((entry) => !entry.archived)
  if (active.length === 0) return null

  const waiting = active.filter((entry) => entry.status === 'wait')
  if (waiting.length > 0) {
    const target = waiting[0]
    return {
      kind: 'wait',
      label: withCount('待确认', waiting.length),
      sessionId: target.sessionId,
      count: waiting.length,
      title: `${waiting.length} 个关联会话等待确认，点击打开`
    }
  }

  const running = active.filter((entry) => entry.status === 'run')
  if (running.length > 0) {
    const target = running[0]
    return {
      kind: 'run',
      label: withCount('运行中', running.length),
      sessionId: target.sessionId,
      count: running.length,
      title: `${running.length} 个关联会话正在运行，点击打开`
    }
  }

  const fresh = active.filter(
    (entry) =>
      Boolean(entry.latestAssistantId) &&
      seen[taskAgentSeenKey(taskId, entry.sessionId)] !== entry.latestAssistantId
  )
  if (fresh.length > 0) {
    const target = fresh[0]
    return {
      kind: 'new',
      label: withCount('新结果', fresh.length),
      sessionId: target.sessionId,
      count: fresh.length,
      title: `${fresh.length} 个关联会话有新回复，点击查看`
    }
  }

  const target = active[0]
  return {
    kind: 'linked',
    label: withCount('Agent', active.length),
    sessionId: target.sessionId,
    count: active.length,
    title:
      active.length > 1
        ? `已关联 ${active.length} 个 Agent 会话，点击打开最近一个`
        : '已关联 Agent 会话，点击打开'
  }
}
