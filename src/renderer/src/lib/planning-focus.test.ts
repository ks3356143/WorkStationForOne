import { describe, expect, it, vi } from 'vitest'
import { focusPlanningTask } from './planning-focus'

describe('focusPlanningTask', () => {
  it('按 taskId 聚焦目标列按钮', () => {
    const target = { dataset: { taskId: 'task-1' }, focus: vi.fn() }
    const other = { dataset: { taskId: 'task-2' }, focus: vi.fn() }
    const root = { querySelectorAll: () => [other, target] } as unknown as ParentNode
    expect(focusPlanningTask(root, 'task-1')).toBe(true)
    expect(target.focus).toHaveBeenCalledOnce()
    expect(other.focus).not.toHaveBeenCalled()
  })

  it('目标不存在时返回 false', () => {
    const root = { querySelectorAll: () => [] } as unknown as ParentNode
    expect(focusPlanningTask(root, 'missing')).toBe(false)
  })
})
