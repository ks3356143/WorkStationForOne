import { describe, expect, it } from 'vitest'
import { taskAgentBadge, type TaskAgentBadgeEntry } from './task-agent-badge'
import { taskAgentSeenKey } from './task-agent-view'

function entry(overrides: Partial<TaskAgentBadgeEntry> = {}): TaskAgentBadgeEntry {
  return {
    sessionId: 's1',
    status: 'idle',
    archived: false,
    ...overrides
  }
}

describe('taskAgentBadge', () => {
  it('无关联会话或全部已归档时不显示角标', () => {
    expect(taskAgentBadge('t1', [], {})).toBeNull()
    expect(taskAgentBadge('t1', [entry({ archived: true })], {})).toBeNull()
  })

  it('仅关联空闲会话且无新结果时显示 Agent 关联角标，点击目标为该会话', () => {
    const badge = taskAgentBadge('t1', [entry({ sessionId: 'sa' })], {})
    expect(badge).toMatchObject({ kind: 'linked', label: 'Agent', sessionId: 'sa', count: 1 })
  })

  it('多个关联会话时 linked 角标带数量且目标取首个未归档会话', () => {
    const badge = taskAgentBadge(
      't1',
      [
        entry({ sessionId: 'old-archived', archived: true }),
        entry({ sessionId: 'a' }),
        entry({ sessionId: 'b' })
      ],
      {}
    )
    expect(badge).toMatchObject({ kind: 'linked', label: 'Agent ×2', sessionId: 'a', count: 2 })
  })

  it('wait（待确认）优先于 run、new 与 linked，目标指向待确认会话', () => {
    const badge = taskAgentBadge(
      't1',
      [
        entry({ sessionId: 'running', status: 'run' }),
        entry({ sessionId: 'fresh', latestAssistantId: 'm1' }),
        entry({ sessionId: 'waiting', status: 'wait' })
      ],
      {}
    )
    expect(badge).toMatchObject({ kind: 'wait', sessionId: 'waiting' })
    expect(badge?.label).toContain('待确认')
  })

  it('run（运行中）优先于 new 与 linked，多个运行中时 label 带数量', () => {
    const badge = taskAgentBadge(
      't1',
      [
        entry({ sessionId: 'fresh', latestAssistantId: 'm1' }),
        entry({ sessionId: 'r1', status: 'run' }),
        entry({ sessionId: 'r2', status: 'run' })
      ],
      {}
    )
    expect(badge).toMatchObject({ kind: 'run', sessionId: 'r1', count: 2 })
    expect(badge?.label).toBe('运行中 ×2')
  })

  it('未读新结果（seen 不等于最新助手消息 id）显示「新结果」，已读后退回 linked', () => {
    const unread = taskAgentBadge('t1', [entry({ sessionId: 'sa', latestAssistantId: 'm2' })], {
      [taskAgentSeenKey('t1', 'sa')]: 'm1'
    })
    expect(unread).toMatchObject({ kind: 'new', label: '新结果', sessionId: 'sa' })

    const seen = taskAgentBadge('t1', [entry({ sessionId: 'sa', latestAssistantId: 'm2' })], {
      [taskAgentSeenKey('t1', 'sa')]: 'm2'
    })
    expect(seen).toMatchObject({ kind: 'linked', label: 'Agent' })
  })

  it('多个未读会话的新结果合并计数，target 取第一个有新结果的会话', () => {
    const badge = taskAgentBadge(
      't1',
      [
        entry({ sessionId: 's1', latestAssistantId: 'm1' }),
        entry({ sessionId: 's2', latestAssistantId: 'm2' })
      ],
      {}
    )
    expect(badge).toMatchObject({ kind: 'new', label: '新结果 ×2', sessionId: 's1', count: 2 })
  })

  it('不同任务的 seen 键互不串扰', () => {
    const badge = taskAgentBadge('t1', [entry({ sessionId: 'sa', latestAssistantId: 'm1' })], {
      [taskAgentSeenKey('t2', 'sa')]: 'm1'
    })
    expect(badge?.kind).toBe('new')
  })
})
