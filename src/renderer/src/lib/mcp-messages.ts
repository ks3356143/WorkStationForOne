import type {
  ExternalMcpServerRecord,
  ExternalMcpUpdateInfo,
  McpImportResult,
  McpToolApproval
} from '@shared/ipc'

export function mcpImportSummary(result: McpImportResult): string {
  const firstError = result.errors[0]
  const parts = [
    `已导入 ${result.added.length} 个`,
    result.skipped.length > 0 ? `跳过 ${result.skipped.length} 个重名` : '',
    result.errors.length > 0
      ? `${result.errors.length} 个错误${firstError ? `（${firstError.name}: ${firstError.message}）` : ''}`
      : ''
  ].filter(Boolean)
  return parts.join(' · ')
}

export function mcpToolPolicyMessage(toolName: string, approval: McpToolApproval): string {
  const label = approval === 'allow' ? '自动批准' : approval === 'deny' ? '禁止' : '每次询问'
  return `${toolName}：${label}`
}

export function mcpTestMessage(server: ExternalMcpServerRecord): string {
  return server.lastError
    ? `${server.name} 测试失败：${server.lastError}`
    : `${server.name} 连接正常 · ${server.toolNames.length} 个工具`
}

export function mcpUpdatesMessage(list: ExternalMcpUpdateInfo[]): string {
  const count = list.filter((item) => item.hasUpdate).length
  return count > 0 ? `${count} 个 MCP 有更新` : '内置 MCP 都是最新版本'
}

export function mcpOAuthBadge(server: ExternalMcpServerRecord): {
  label: string
  className: string
  title: string
} {
  const state = server.oauth?.state
  const text =
    state === 'connected'
      ? '已连接'
      : state === 'expired'
        ? '已过期'
        : state === 'error'
          ? '需重新登录'
          : '未登录'
  return {
    label: `OAuth · ${text}`,
    className: state === 'connected' ? 'oauth-ok' : server.oauth ? 'warn' : '',
    title: server.oauth?.lastError || ''
  }
}

export function mcpTrustConfirmKey(id: string): string {
  return `trust:mcp:${id}`
}

export function mcpRemoveConfirmKey(id: string): string {
  return `mcp:${id}`
}

export function mcpToggleLabel(server: ExternalMcpServerRecord, confirmKey: string): string {
  if (server.enabled) return '已启用'
  return confirmKey === mcpTrustConfirmKey(server.id) ? '确认信任并启用' : '启用'
}

export function mcpRemoveLabel(server: ExternalMcpServerRecord, confirmKey: string): string {
  return confirmKey === mcpRemoveConfirmKey(server.id) ? '确认移除' : '移除'
}

export function mcpToolTags(server: ExternalMcpServerRecord): {
  visible: string[]
  overflow: number
} {
  return {
    visible: server.toolNames.slice(0, 5),
    overflow: Math.max(0, server.toolNames.length - 5)
  }
}
