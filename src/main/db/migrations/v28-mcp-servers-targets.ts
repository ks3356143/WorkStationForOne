import type { Migration } from './types'

export const migration: Migration = {
  // 外部 MCP 的 Agent 归属：both 表示 Claude 与 Codex 都下发。
  // 旧库里的 Server 一律视为 both，不改变既有会话行为。
  version: 28,
  sql: `
      ALTER TABLE mcp_servers ADD COLUMN targets TEXT NOT NULL DEFAULT 'both'
        CHECK (targets IN ('both', 'claude', 'codex'));
    `
}
