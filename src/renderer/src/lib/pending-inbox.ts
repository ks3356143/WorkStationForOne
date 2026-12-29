/** 与 collectPendingItems 数量完全一致的轻量计数（只数条数，供状态栏等高频选择器使用）。 */
export function countPendingItems(state: PendingInboxSourceInput): number {
  const seen = new Set<string>()
  let count = 0
  for (const session of state.sessions) {
    seen.add(session.id)
    if (state.toolPermissions?.[session.id]) count += 1
    count += state.toolPermissionQueues?.[session.id]?.length ?? 0
    if (state.mcpPermissions?.[session.id]) count += 1
    if (state.agentQuestions?.[session.id]) count += 1
  }
  for (const sid of Object.keys(state.toolPermissions ?? {})) {
    if (!seen.has(sid)) count += 1
  }
  for (const sid of Object.keys(state.mcpPermissions ?? {})) {
    if (!seen.has(sid)) count += 1
  }
  for (const sid of Object.keys(state.agentQuestions ?? {})) {
    if (!seen.has(sid)) count += 1
  }
  return count
}

import type { ToolPermission } from '../types'
import type { McpPermissionRequest } from '@shared/ipc'
import type { AgentQuestionRequest } from '@shared/agent-stream'
import type { Session } from '../types'

export type PendingInboxKind = 'tool' | 'mcp' | 'question'

export interface PendingInboxItem {
  key: string
  sessionId: string
  sessionTitle: string
  kind: PendingInboxKind
  title: string
  summary: string
  queued: boolean
  canQuickResolve: boolean
  canAllowWorkspace: boolean
  actionLabel: string
}

export interface PendingInboxSourceInput {
  sessions: readonly Session[]
  toolPermissions: Record<string, ToolPermission>
  toolPermissionQueues?: Record<string, ToolPermission[]>
  mcpPermissions: Record<string, McpPermissionRequest>
  agentQuestions: Record<string, AgentQuestionRequest>
}

export interface PendingInboxSource {
  sessions: Session[]
  items: PendingInboxItem[]
}

/** 只读取真实审批来源（不含早期原型遗留的 state.permission 死字段）。 */
export function pendingInboxSource(state: PendingInboxSourceInput): PendingInboxSource {
  return {
    sessions: [...state.sessions],
    items: collectPendingItems(state)
  }
}

export function collectPendingItems(state: PendingInboxSourceInput): PendingInboxItem[] {
  const items: PendingInboxItem[] = []
  const sessionById = new Map(state.sessions.map((session) => [session.id, session] as const))
  const titleFor = (sessionId: string) => sessionById.get(sessionId)?.title || sessionId

  const pushTool = (request: ToolPermission, queued: boolean, ownerSessionId: string) => {
    items.push({
      key: `tool:${request.requestId}`,
      sessionId: ownerSessionId,
      sessionTitle: titleFor(ownerSessionId),
      kind: 'tool',
      title: request.toolName,
      summary: request.detail || request.description || '',
      queued,
      canQuickResolve: !queued,
      canAllowWorkspace: Boolean(request.workspaceScope),
      actionLabel: '去卡片处理'
    })
  }

  const seenSessionIds = new Set<string>()
  for (const session of state.sessions) {
    seenSessionIds.add(session.id)
    const currentTool = state.toolPermissions?.[session.id]
    if (currentTool) pushTool(currentTool, false, session.id)
    for (const queuedTool of state.toolPermissionQueues?.[session.id] ?? []) {
      pushTool(queuedTool, true, session.id)
    }
    const mcp = state.mcpPermissions?.[session.id]
    if (mcp) {
      items.push({
        key: `mcp:${mcp.requestId}`,
        sessionId: session.id,
        sessionTitle: session.title || session.id,
        kind: 'mcp',
        title: `MCP · ${mcp.tool}`,
        summary: mcp.detail || mcp.preview || '',
        queued: false,
        canQuickResolve: true,
        canAllowWorkspace: true,
        actionLabel: '去卡片处理'
      })
    }
    const question = state.agentQuestions?.[session.id]
    if (question) {
      const firstText = question.questions?.[0]?.question ?? '等待回答问题'
      items.push({
        key: `question:${question.requestId}`,
        sessionId: session.id,
        sessionTitle: session.title || session.id,
        kind: 'question',
        title:
          (question.questions?.length ?? 0) > 1 ? `${question.questions.length} 个问题` : '问题',
        summary: firstText.slice(0, 120),
        queued: false,
        canQuickResolve: false,
        canAllowWorkspace: false,
        actionLabel: '去回答'
      })
    }
  }

  // 兜底：sessionId 不在会话列表（或已归档但审批卡仍在）时不静默吞掉当前卡
  for (const [sid, currentTool] of Object.entries(state.toolPermissions ?? {})) {
    if (!seenSessionIds.has(sid)) pushTool(currentTool, false, sid)
  }
  for (const [sid, mcp] of Object.entries(state.mcpPermissions ?? {})) {
    if (!seenSessionIds.has(sid)) {
      items.push({
        key: `mcp:${mcp.requestId}`,
        sessionId: sid,
        sessionTitle: titleFor(sid),
        kind: 'mcp',
        title: `MCP · ${mcp.tool}`,
        summary: mcp.detail || '',
        queued: false,
        canQuickResolve: true,
        canAllowWorkspace: true,
        actionLabel: '去卡片处理'
      })
    }
  }
  for (const [sid, question] of Object.entries(state.agentQuestions ?? {})) {
    if (!seenSessionIds.has(sid)) {
      items.push({
        key: `question:${question.requestId}`,
        sessionId: sid,
        sessionTitle: titleFor(sid),
        kind: 'question',
        title: '问题',
        summary: question.questions?.[0]?.question?.slice(0, 120) ?? '',
        queued: false,
        canQuickResolve: false,
        canAllowWorkspace: false,
        actionLabel: '去回答'
      })
    }
  }

  return items
}
