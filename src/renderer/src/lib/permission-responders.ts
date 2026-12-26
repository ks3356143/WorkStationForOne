import type { McpPermissionDecision, McpPermissionRequest } from '@shared/ipc'
import type { ToolPermission } from '../types'
import { useWorkstation } from '../store/useWorkstation'

type ToolDecision = 'once' | 'session' | 'workspace' | 'deny'

/** 与 AgentDock 原审批卡共用同一回写语义：先摘卡，桥失败 / 抛错时换新对象引用恢复卡片。 */
export async function respondToolApproval(
  request: ToolPermission,
  decision: ToolDecision,
  bridge: (payload: {
    requestId: string
    allow: boolean
    scope?: Exclude<ToolDecision, 'deny'>
    message?: string
  }) => Promise<boolean> = (payload) =>
    window.ws?.agent?.respondPermission(payload) ?? Promise.resolve(false)
): Promise<boolean> {
  const { requestId, sessionId } = request
  const allow = decision !== 'deny'
  useWorkstation.getState().clearToolPermission(sessionId)
  try {
    const ok = await bridge({
      requestId,
      allow,
      ...(allow ? { scope: decision } : { message: '用户拒绝' })
    })
    if (!ok) {
      console.error('[agent] 审批请求已失效')
      restoreIfEmpty(sessionId, request)
    }
    return ok
  } catch (error) {
    console.error('[agent] 回写审批失败', error)
    restoreIfEmpty(sessionId, request)
    return false
  }
}

function restoreIfEmpty(sessionId: string, request: ToolPermission): void {
  const state = useWorkstation.getState()
  if (!state.toolPermissions[sessionId]) {
    state.setToolPermission(sessionId, { ...request })
  }
}

export async function respondMcpApproval(
  request: McpPermissionRequest,
  decision: McpPermissionDecision,
  bridge: (payload: { requestId: string; decision: McpPermissionDecision }) => Promise<boolean> = (
    payload
  ) => window.ws?.mcp?.respondPermission(payload) ?? Promise.resolve(false)
): Promise<boolean> {
  const { requestId, sessionId } = request
  useWorkstation.getState().clearMcpPermission(sessionId)
  try {
    const ok = await bridge({ requestId, decision })
    if (!ok) {
      console.error('[agent] MCP 审批请求已失效')
      if (!useWorkstation.getState().mcpPermissions[sessionId]) {
        useWorkstation.getState().setMcpPermission({ ...request })
      }
    }
    return ok
  } catch (error) {
    console.error('[agent] MCP 审批回写失败', error)
    if (!useWorkstation.getState().mcpPermissions[sessionId]) {
      useWorkstation.getState().setMcpPermission({ ...request })
    }
    return false
  }
}
