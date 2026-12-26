import { useEffect, useMemo, useState } from 'react'
import { m } from 'motion/react'
import type { AgentTaskTraceItem } from '@shared/ipc'
import { agentSessionDate } from '../../lib/agent'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import { markTaskAgentSeen, readTaskAgentSeen, taskAgentSeenKey } from '../../lib/task-agent-view'
import { requestDiffScroll } from '../../lib/session-nav-events'
import { useWorkstation } from '../../store/useWorkstation'

const STATUS_LABEL: Record<string, string> = {
  run: '运行中',
  wait: '待确认',
  idle: '空闲'
}

interface TaskAgentTraceProps {
  taskId: string
}

/** 任务详情里的「Agent 追踪」：该任务关联会话的最新回复与文件改动。 */
export function TaskAgentTrace({ taskId }: TaskAgentTraceProps) {
  const sessions = useWorkstation((state) => state.sessions)
  const openAgentSession = useWorkstation((state) => state.openAgentSession)
  const composeAgent = useWorkstation((state) => state.composeAgent)
  const reduceMotion = motionDisabled()
  const [items, setItems] = useState<AgentTaskTraceItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  // 挂载时快照一次；AgentDock 另处写入依赖「任务 / Agent 视图互斥」，回任务时本组件重挂载重读。
  const [seen, setSeen] = useState(readTaskAgentSeen)

  // 会话状态与更新时间变化时重读；运行中不逐 token 拉取，只随回合结束后的状态刷新。
  // 渲染层 Session 没有 updatedAt，只有 meta；meta 在回合结束时由 withAgentMeta 重写，用它当刷新签名。
  const signature = useMemo(
    () =>
      sessions
        .filter((session) => session.taskId === taskId)
        .map((session) => `${session.id}:${session.status}:${session.meta}`)
        .join('|'),
    [sessions, taskId]
  )

  // biome-ignore lint/correctness/useExhaustiveDependencies: signature / reload 只是重新拉取的触发条件，effect 内不读取
  useEffect(() => {
    let alive = true
    const api = typeof window === 'undefined' ? undefined : window.ws?.agent
    if (!api?.taskTrace) {
      setItems([])
      setLoading(false)
      setError(null)
      return
    }
    setLoading(true)
    void api
      .taskTrace(taskId)
      .then((rows) => {
        if (!alive) return
        setItems(rows)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (!alive) return
        setItems([])
        setError(reason instanceof Error ? reason.message : '追踪读取失败')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [taskId, signature, reload])

  return (
    <div className="w1-taskagent">
      <div className="w1-taskagenthead">
        <span className="w1-taskagentlabel">Agent 追踪</span>
      </div>
      {loading && items.length === 0 ? (
        <div className="w1-taskagentempty">
          <b>读取中…</b>
        </div>
      ) : error ? (
        <div className="w1-taskagentempty">
          <b>追踪读取失败</b>
          <span>{error}</span>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="w1-taskagentempty">
          <b>还没有关联的 Agent 会话。</b>
          <span>点「交给 Agent」会为这条任务开一个专属会话，回复与文件改动记在这里。</span>
        </div>
      ) : (
        <div className="w1-taskagentlist">
          {items.slice(0, 20).map((item) => {
            const statusLabel = STATUS_LABEL[item.session.status] ?? '空闲'
            const markSeen = () => {
              const messageId = item.latestMessage?.id
              if (!messageId) return
              markTaskAgentSeen(taskId, item.session.id, messageId)
              setSeen((current) => ({
                ...current,
                [taskAgentSeenKey(taskId, item.session.id)]: messageId
              }))
            }
            return (
              <m.div
                key={item.session.id}
                className="w1-taskagentrow"
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0 : DURATION.ui, ease: EASE_OUT }}
              >
                <span className={`w1-taskagentstatus ${item.session.status}`} title={statusLabel} />
                <div className="w1-taskagentbody">
                  <b>{item.session.title}</b>
                  <span className="w1-taskagentstate">
                    {statusLabel} · {agentSessionDate(item.session.updatedAt, Date.now())}
                  </span>
                  {item.latestMessage ? (
                    <p className={item.latestMessage.error ? 'error' : undefined}>
                      {item.latestMessage.text}
                    </p>
                  ) : (
                    <p>还没有助手回复</p>
                  )}
                  {item.changes ? (
                    <small>
                      {item.changes.files.length} 个文件 · +{item.changes.additions} · −
                      {item.changes.deletions}
                    </small>
                  ) : null}
                </div>
                {item.latestMessage &&
                seen[taskAgentSeenKey(taskId, item.session.id)] !== item.latestMessage.id ? (
                  <em>新结果</em>
                ) : null}
                {item.session.archived ? (
                  <span className="w1-taskagentarchived">已归档</span>
                ) : (
                  <>
                    {item.changes && item.changes.files.length > 0 ? (
                      <button
                        className="w1-taskagentopen"
                        type="button"
                        title="跳到会话并定位最后一张带改动的工具卡"
                        onClick={() => {
                          markSeen()
                          openAgentSession(item.session.id)
                          requestDiffScroll(item.session.id)
                        }}
                      >
                        改动
                      </button>
                    ) : null}
                    <button
                      className="w1-taskagentopen"
                      type="button"
                      title="回到会话并预填「基于上次结果继续：」，只预填不自动发送"
                      onClick={() => {
                        markSeen()
                        openAgentSession(item.session.id)
                        composeAgent('基于上次结果继续：')
                      }}
                    >
                      追问
                    </button>
                    <button
                      className="w1-taskagentopen"
                      type="button"
                      onClick={() => {
                        markSeen()
                        openAgentSession(item.session.id)
                      }}
                    >
                      打开
                    </button>
                  </>
                )}
              </m.div>
            )
          })}
        </div>
      )}
    </div>
  )
}
