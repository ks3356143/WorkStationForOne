import { useCallback, useMemo } from 'react'
import { formatClock } from '../lib/date'
import { statusIslandState, type StatusIslandState } from '../lib/status-island'
import { useNow } from '../lib/useNow'
import {
  selectApprovalCount,
  selectFirstRunningSessionId,
  selectPendingSessionId,
  useWorkstation
} from '../store/useWorkstation'
import { StatusIsland } from './effects/StatusIsland'
import { WindowControls } from './WindowControls'

interface TopBarProps {
  onCommand: () => void
}

export function TopBar({ onCommand }: TopBarProps) {
  const now = useNow()
  const approvalCount = useWorkstation(selectApprovalCount)
  const pendingSessionId = useWorkstation(selectPendingSessionId)
  const runningSessionId = useWorkstation(selectFirstRunningSessionId)
  const focusLabel = useWorkstation((state) => state.focus?.label ?? null)
  const focusRemaining = useWorkstation((state) => state.focusRemaining)
  const motionOn = useWorkstation((state) => state.motionOn)
  const openAgentSession = useWorkstation((state) => state.openAgentSession)
  const openFocusOverlay = useWorkstation((state) => state.openFocusOverlay)
  const islandState = useMemo(
    () =>
      statusIslandState({
        approvalCount,
        pendingSessionId,
        runningSessionId,
        focusLabel,
        focusRemaining
      }),
    [approvalCount, pendingSessionId, runningSessionId, focusLabel, focusRemaining]
  )
  const activateIsland = useCallback(
    (state: StatusIslandState) => {
      if (state.kind === 'focus') openFocusOverlay()
      else if (state.sessionId) openAgentSession(state.sessionId)
    },
    [openFocusOverlay, openAgentSession]
  )

  return (
    <header className="w1-bar">
      <div className="w1-brand">
        <span className="w1-mark">W/1</span>
        <div className="w1-ws">
          <b className="w1-wsname">WorkStationForOne</b>
          <small>// 个人 AGENT 工作站</small>
        </div>
      </div>

      <button
        className="w1-cmd"
        type="button"
        aria-label="搜索、跳转，或直接问 agent"
        onClick={onCommand}
      >
        <span className="w1-prompt">&gt;</span>
        <span className="w1-cmdtext w1-cmdlong">搜索、跳转，或直接问 agent</span>
        <span className="w1-cmdtext w1-cmdshort">搜索 / 跳转 / 问 Agent</span>
        <kbd>Ctrl K</kbd>
      </button>

      <div className="w1-sys">
        <i />
        SYS {formatClock(now)}
      </div>

      <div className="w1-topbarstatus">
        <StatusIsland state={islandState} onActivate={activateIsland} motionOff={!motionOn} />
      </div>

      <WindowControls />
    </header>
  )
}
