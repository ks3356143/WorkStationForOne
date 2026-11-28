import { describe, expect, it } from 'vitest'
import { formatCountdown } from './focus-time'

describe('formatCountdown', () => {
  it('把秒数格式化为至少两位的分钟与秒', () => {
    expect(formatCountdown(0)).toBe('00:00')
    expect(formatCountdown(5)).toBe('00:05')
    expect(formatCountdown(59)).toBe('00:59')
    expect(formatCountdown(60)).toBe('01:00')
    expect(formatCountdown(125)).toBe('02:05')
    expect(formatCountdown(3599)).toBe('59:59')
    expect(formatCountdown(3661)).toBe('61:01')
  })
})
