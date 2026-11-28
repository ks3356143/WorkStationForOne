import { MCP_PERMISSION_TIMEOUT_MS } from '../../../shared/ipc'

const approvalDeadlines = new Map<string, number>()

export function mcpApprovalExpiresAt(requestId: string, now = Date.now()): number {
  const existing = approvalDeadlines.get(requestId)
  if (existing !== undefined) return existing
  const expiresAt = now + MCP_PERMISSION_TIMEOUT_MS
  approvalDeadlines.set(requestId, expiresAt)
  if (typeof window !== 'undefined') {
    window.setTimeout(() => approvalDeadlines.delete(requestId), MCP_PERMISSION_TIMEOUT_MS + 1000)
  }
  return expiresAt
}

export function clearMcpApprovalDeadline(requestId: string): void {
  approvalDeadlines.delete(requestId)
}
