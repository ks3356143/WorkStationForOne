import type { McpToolApproval } from '../../shared/ipc'

export function externalMcpPlanDecision(
  planMode: boolean,
  readOnlyHint: unknown,
  approval: McpToolApproval | undefined
): 'allow' | 'deny' | 'ask' {
  // readOnlyHint 由服务端声明，不能单独授权；计划模式还要求用户显式 allow。
  if (planMode) return readOnlyHint === true && approval === 'allow' ? 'allow' : 'deny'
  return approval ?? 'ask'
}
