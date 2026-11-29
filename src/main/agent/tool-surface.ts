import type { ApprovalAgent } from '../../shared/approval-rules'
import type { AgentCapabilityRuntime } from '../capabilities'

export interface ToolSurfacePolicy {
  disabledClaudeTools: string[]
  codexFlags: string[]
  codexDeniedTools: string[]
  priorityPrompt: string
}

export async function loadToolSurface(
  capabilities: AgentCapabilityRuntime | undefined,
  _agent: ApprovalAgent
): Promise<ToolSurfacePolicy> {
  if (!capabilities) {
    return {
      disabledClaudeTools: [],
      codexFlags: [],
      codexDeniedTools: [],
      priorityPrompt: ''
    }
  }
  try {
    const policy = capabilities.toolSurface.nativePolicy(_agent)
    return {
      disabledClaudeTools: policy.disabledClaudeTools,
      codexFlags: policy.codexFlags,
      codexDeniedTools: policy.codexDeniedTools,
      priorityPrompt: capabilities.toolSurface.priorityPrompt(_agent)
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`无法读取工具面设置，本轮未启动：${detail}`)
  }
}
