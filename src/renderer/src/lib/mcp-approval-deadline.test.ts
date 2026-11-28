import { describe, expect, it } from 'vitest'
import { clearMcpApprovalDeadline, mcpApprovalExpiresAt } from './mcp-approval-deadline'

describe('MCP approval deadline', () => {
  it('首次展示开始计时，重挂载复用同一过期时间', () => {
    const requestId = 'remount-request'
    clearMcpApprovalDeadline(requestId)
    expect(mcpApprovalExpiresAt(requestId, 1000)).toBe(61000)
    expect(mcpApprovalExpiresAt(requestId, 5000)).toBe(61000)
    clearMcpApprovalDeadline(requestId)
  })

  it('不同请求互不影响，清理后按新展示时刻重新计时', () => {
    clearMcpApprovalDeadline('request-a')
    clearMcpApprovalDeadline('request-b')
    expect(mcpApprovalExpiresAt('request-a', 1000)).toBe(61000)
    expect(mcpApprovalExpiresAt('request-b', 2000)).toBe(62000)
    clearMcpApprovalDeadline('request-a')
    expect(mcpApprovalExpiresAt('request-a', 9000)).toBe(69000)
    clearMcpApprovalDeadline('request-a')
    clearMcpApprovalDeadline('request-b')
  })
})
