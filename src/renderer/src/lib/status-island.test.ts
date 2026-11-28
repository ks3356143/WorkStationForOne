import { describe, expect, it } from 'vitest'
import { statusIslandContentKey, statusIslandState } from './status-island'

const idle = {
  approvalCount: 0,
  pendingSessionId: '',
  runningSessionId: '',
  focusLabel: null
}

describe('statusIslandState', () => {
  it('审批优先于运行、专注与空闲，并保留待审批会话', () => {
    expect(
      statusIslandState({
        approvalCount: 3,
        pendingSessionId: 'approval-session',
        runningSessionId: 'running-session',
        focusLabel: '写方案'
      })
    ).toEqual({
      kind: 'approval',
      label: '待审批',
      count: 3,
      sessionId: 'approval-session'
    })
  })

  it('没有审批时优先显示第一个运行会话', () => {
    expect(
      statusIslandState({
        ...idle,
        runningSessionId: 'running-session',
        focusLabel: '写方案'
      })
    ).toEqual({
      kind: 'agent',
      label: 'Agent 运行中',
      count: 1,
      sessionId: 'running-session'
    })
  })

  it('没有审批与运行会话时显示专注标签与剩余秒数', () => {
    expect(statusIslandState({ ...idle, focusLabel: '写方案', focusRemaining: 125 })).toEqual({
      kind: 'focus',
      label: '专注中',
      count: 125,
      focusLabel: '写方案'
    })
  })

  it('全部空闲时显示就绪且不携带会话或专注信息', () => {
    expect(statusIslandState(idle)).toEqual({ kind: 'idle', label: '就绪', count: 0 })
  })

  it('专注倒计时每秒更新不重建状态岛内容，审批计数变化仍重建', () => {
    const focusBefore = statusIslandState({ ...idle, focusLabel: '写方案', focusRemaining: 125 })
    const focusAfter = statusIslandState({ ...idle, focusLabel: '写方案', focusRemaining: 124 })
    expect(statusIslandContentKey(focusAfter)).toBe(statusIslandContentKey(focusBefore))
    expect(statusIslandContentKey(statusIslandState({ ...idle, approvalCount: 2 }))).not.toBe(
      statusIslandContentKey(statusIslandState({ ...idle, approvalCount: 1 }))
    )
  })
})
