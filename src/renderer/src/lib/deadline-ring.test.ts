import { describe, expect, it } from 'vitest'
import { deadlineState, formatDeadlineRemaining } from './deadline-ring'

describe('deadline ring', () => {
  it('夹取进度并区分正常、警告与到期', () => {
    expect(deadlineState(1000, 31000, 30000, 5000)).toEqual({
      remainingMs: 30000,
      progress: 1,
      phase: 'normal'
    })
    expect(deadlineState(1000, 5000, 30000, 5000)).toEqual({
      remainingMs: 4000,
      progress: 4000 / 30000,
      phase: 'warning'
    })
    expect(deadlineState(1000, 500, 30000, 5000)).toEqual({
      remainingMs: 0,
      progress: 0,
      phase: 'expired'
    })
  })

  it('非法过期时间按到期处理，文本向上取整到秒', () => {
    expect(deadlineState(1000, Number.NaN).phase).toBe('expired')
    expect(formatDeadlineRemaining(0)).toBe('已超时')
    expect(formatDeadlineRemaining(1001)).toBe('2 秒')
    expect(formatDeadlineRemaining(61000)).toBe('1 分 1 秒')
  })
})
