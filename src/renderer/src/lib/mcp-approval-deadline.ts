import { MCP_PERMISSION_TIMEOUT_MS } from '../../../shared/ipc'

const approvalDeadlines = new Map<string, number>()
const approvalTimers = new Map<string, ReturnType<typeof setTimeout>>()

/** 权限事件到达时开始计时；卡片重挂载只读同一截止时间。 */
export function cacheMcpApprovalDeadline(requestId: string, now = Date.now()): number {
  const existing = approvalDeadlines.get(requestId)
  if (existing !== undefined) return existing
  const expiresAt = now + MCP_PERMISSION_TIMEOUT_MS
  approvalDeadlines.set(requestId, expiresAt)
  approvalTimers.set(
    requestId,
    setTimeout(() => clearMcpApprovalDeadline(requestId), MCP_PERMISSION_TIMEOUT_MS + 1000)
  )
  return expiresAt
}

export function readMcpApprovalDeadline(requestId: string): number | undefined {
  return approvalDeadlines.get(requestId)
}

export function clearMcpApprovalDeadline(requestId: string): void {
  approvalDeadlines.delete(requestId)
  const timer = approvalTimers.get(requestId)
  if (timer !== undefined) clearTimeout(timer)
  approvalTimers.delete(requestId)
}
