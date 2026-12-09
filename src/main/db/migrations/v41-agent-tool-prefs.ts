import type { Migration } from './types'

export const migration: Migration = {
  // 工具面：按 Agent 保存原生工具开关与 MCP / 技能排序。
  version: 41,
  sql: `
      CREATE TABLE agent_tool_prefs (
        agent TEXT NOT NULL CHECK (agent IN ('claude', 'codex')),
        tool_key TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (agent, tool_key)
      );
    `
}
