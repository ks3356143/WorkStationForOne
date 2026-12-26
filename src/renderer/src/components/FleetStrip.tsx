import type { FleetSummary } from '../lib/fleet'
import { useWorkstation } from '../store/useWorkstation'

interface FleetStripProps {
  summary: FleetSummary
  onOpenFleet: () => void
  onOpenPendingInbox?: () => void
}

export function FleetStrip({ summary, onOpenFleet, onOpenPendingInbox }: FleetStripProps) {
  const openAgentSession = useWorkstation((state) => state.openAgentSession)
  const activeSessionId = useWorkstation((state) => state.activeSessionId)
  const activeView = useWorkstation((state) => state.activeView)
  const waitingId = summary.waitingSessionId
  const waitingActive =
    waitingId !== null && waitingId === activeSessionId && activeView === 'agent'

  return (
    <div className="w1-fleet" role="group" aria-label="Agent 舰队状态">
      <div className="w1-frow">
        <span className="w1-fcell run">
          <b>{summary.running}</b>
          运行
        </span>
        <span className="w1-fcell wait">
          <b>{summary.waiting}</b>
          待确认
        </span>
        <span className="w1-fcell">
          <b>{summary.idle}</b>
          空闲
        </span>
        <span className="w1-fcell total">
          <b>{summary.total}</b>
          会话
        </span>
      </div>
      {waitingId && !waitingActive ? (
        <button
          className="w1-fjump"
          type="button"
          title="打开待确认收件箱集中处理"
          onClick={() => (onOpenPendingInbox ? onOpenPendingInbox() : openAgentSession(waitingId))}
        >
          <i />
          {summary.waiting} 个待确认 · 去处理
        </button>
      ) : null}
      <button className="w1-fleetopenlink" type="button" onClick={onOpenFleet}>
        打开舰队控制台
        <span aria-hidden="true">›</span>
      </button>
    </div>
  )
}
