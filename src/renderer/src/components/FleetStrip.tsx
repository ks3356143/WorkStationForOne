import type { FleetSummary } from '../lib/fleet'
import { selectApprovalCount, useWorkstation } from '../store/useWorkstation'

interface FleetStripProps {
  summary: FleetSummary
  onOpenFleet: () => void
  onOpenPendingInbox?: () => void
}

export function FleetStrip({ summary, onOpenFleet, onOpenPendingInbox }: FleetStripProps) {
  const openAgentSession = useWorkstation((state) => state.openAgentSession)
  // 跳转按钮用审批项数（与状态栏「待审批 N」、收件箱条数一致）；上方四格仍为会话状态分桶。
  const approvalCount = useWorkstation(selectApprovalCount)
  const waitingId = summary.waitingSessionId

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
      {approvalCount > 0 ? (
        <button
          className="w1-fjump"
          type="button"
          title="打开待确认收件箱集中处理"
          onClick={() =>
            onOpenPendingInbox
              ? onOpenPendingInbox()
              : waitingId
                ? openAgentSession(waitingId)
                : undefined
          }
        >
          <i />
          {approvalCount} 项待确认 · 去处理
        </button>
      ) : null}
      <button className="w1-fleetopenlink" type="button" onClick={onOpenFleet}>
        打开舰队控制台
        <span aria-hidden="true">›</span>
      </button>
    </div>
  )
}
