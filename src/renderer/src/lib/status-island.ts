export type StatusIslandKind = 'approval' | 'agent' | 'focus' | 'idle'

export interface StatusIslandState {
  kind: StatusIslandKind
  label: string
  count: number
  sessionId?: string
  focusLabel?: string
}

/** 专注秒数只更新 RollingNumber，不每秒重建整块状态岛内容。 */
export function statusIslandContentKey(state: StatusIslandState): string {
  const count = state.kind === 'focus' ? 0 : state.count
  return `${state.kind}:${count}:${state.sessionId ?? ''}:${state.focusLabel ?? ''}`
}

export function statusIslandState(input: {
  approvalCount: number
  pendingSessionId: string
  runningSessionId: string
  focusLabel: string | null
  focusRemaining?: number | null
}): StatusIslandState {
  if (input.approvalCount > 0) {
    return {
      kind: 'approval',
      label: '待审批',
      count: input.approvalCount,
      sessionId: input.pendingSessionId
    }
  }
  if (input.runningSessionId) {
    return {
      kind: 'agent',
      label: 'Agent 运行中',
      count: 1,
      sessionId: input.runningSessionId
    }
  }
  if (input.focusLabel) {
    return {
      kind: 'focus',
      label: '专注中',
      count: Math.max(0, input.focusRemaining ?? 0),
      focusLabel: input.focusLabel
    }
  }
  return { kind: 'idle', label: '就绪', count: 0 }
}
