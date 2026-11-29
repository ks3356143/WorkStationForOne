import { describe, expect, it } from 'vitest'
import { assertCheckpointRollback } from './checkpoint-policy'

describe('checkpoint rollback policy', () => {
  it('只允许当前会话最新且工作区一致的检查点回退', () => {
    const latest = { id: 'c2', workspace: '/work/a' }
    expect(() =>
      assertCheckpointRollback({
        checkpoint: { id: 'c1', workspace: '/work/a' },
        latest,
        sessionWorkspace: '/work/a',
        active: false
      })
    ).toThrow(/最新/)
    expect(() =>
      assertCheckpointRollback({
        checkpoint: latest,
        latest,
        sessionWorkspace: '/work/b',
        active: false
      })
    ).toThrow(/工作区/)
    expect(
      assertCheckpointRollback({
        checkpoint: latest,
        latest,
        sessionWorkspace: '/work/a',
        active: false
      })
    ).toBe('/work/a')
  })

  it('运行中与旧格式检查点均拒绝回退', () => {
    const latest = { id: 'c1', workspace: '/work/a' }
    expect(() =>
      assertCheckpointRollback({
        checkpoint: latest,
        latest,
        sessionWorkspace: '/work/a',
        active: true
      })
    ).toThrow(/运行/)
    expect(() =>
      assertCheckpointRollback({
        checkpoint: { id: 'c1' },
        latest,
        sessionWorkspace: '/work/a',
        active: false
      })
    ).toThrow(/工作区/)
  })
})
