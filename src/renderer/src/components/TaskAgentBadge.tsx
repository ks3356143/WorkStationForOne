import { useEffect, useMemo, useState } from 'react'
import { taskAgentBadge, type TaskAgentBadgeEntry } from '../lib/task-agent-badge'
import { markTaskAgentSeen, readTaskAgentSeen } from '../lib/task-agent-view'
import { useWorkstation } from '../store/useWorkstation'

interface TaskAgentBadgeProps {
  taskId: string
  onOpenSession?: (sessionId: string) => void
}

/** 任务行 / 今日格上的 Agent 关联角标；点击直达会话且绝不触发外层勾选或展开。 */
export function TaskAgentBadge({ taskId, onOpenSession }: TaskAgentBadgeProps) {
  const sessions = useWorkstation((state) => state.sessions)
  const openAgentSession = useWorkstation((state) => state.openAgentSession)

  const signature = useMemo(
    () =>
      sessions
        .filter((session) => session.taskId === taskId)
        .map(
          (session) => `${session.id}:${session.status}:${session.meta}:${session.archived ? 1 : 0}`
        )
        .join('|'),
    [sessions, taskId]
  )

  const [ipcResult, setIpcResult] = useState<{
    signature: string
    entries: TaskAgentBadgeEntry[]
  } | null>(null)
  const [seen, setSeen] = useState(() => readTaskAgentSeen())

  useEffect(() => {
    let alive = true
    const api = typeof window === 'undefined' ? undefined : window.ws?.agent
    if (!api?.taskTrace || !signature) {
      setIpcResult(null)
      return
    }
    void api
      .taskTrace(taskId)
      .then((rows) => {
        if (!alive) return
        setIpcResult({
          signature,
          entries: rows.map((row) => ({
            sessionId: row.session.id,
            status: row.session.status,
            archived: row.session.archived,
            latestAssistantId: row.latestMessage?.id
          }))
        })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [taskId, signature])

  const entries = useMemo<TaskAgentBadgeEntry[]>(() => {
    const usable = ipcResult?.signature === signature ? ipcResult.entries : []
    const latestById = new Map(
      usable.map((entry) => [entry.sessionId, entry.latestAssistantId] as const)
    )
    return sessions
      .filter((session) => session.taskId === taskId)
      .map((session) => ({
        sessionId: session.id,
        status: session.status,
        archived: session.archived,
        latestAssistantId: latestById.get(session.id)
      }))
  }, [sessions, taskId, ipcResult, signature])

  const model = taskAgentBadge(taskId, entries, seen)
  if (!model) return null

  const open = () => {
    const target = entries.find((entry) => entry.sessionId === model.sessionId)
    if (target?.latestAssistantId) {
      markTaskAgentSeen(taskId, target.sessionId, target.latestAssistantId)
      setSeen(readTaskAgentSeen())
    }
    if (onOpenSession) onOpenSession(model.sessionId)
    else openAgentSession(model.sessionId)
  }

  return (
    <span
      role="button"
      tabIndex={0}
      className={`w1-taskagentbadge ${model.kind}`}
      data-badge-kind={model.kind}
      data-session-id={model.sessionId}
      aria-label={`打开关联的 Agent 会话：${model.label}`}
      title={model.title}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        open()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        open()
      }}
    >
      <i aria-hidden="true" />
      {model.label}
    </span>
  )
}
