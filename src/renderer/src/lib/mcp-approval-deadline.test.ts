import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cacheMcpApprovalDeadline,
  clearMcpApprovalDeadline,
  readMcpApprovalDeadline
} from './mcp-approval-deadline'

afterEach(() => {
  vi.useRealTimers()
  clearMcpApprovalDeadline('event-request')
})

describe('MCP approval deadline', () => {
  it('收到权限事件时缓存，重挂载只读同一截止时间', () => {
    expect(cacheMcpApprovalDeadline('event-request', 1000)).toBe(61000)
    expect(cacheMcpApprovalDeadline('event-request', 5000)).toBe(61000)
    expect(readMcpApprovalDeadline('event-request')).toBe(61000)
  })

  it('解决或超时后清理缓存', () => {
    vi.useFakeTimers()
    cacheMcpApprovalDeadline('event-request', 1000)
    clearMcpApprovalDeadline('event-request')
    expect(readMcpApprovalDeadline('event-request')).toBeUndefined()
    cacheMcpApprovalDeadline('event-request', 1000)
    vi.advanceTimersByTime(61001)
    expect(readMcpApprovalDeadline('event-request')).toBeUndefined()
  })
})
