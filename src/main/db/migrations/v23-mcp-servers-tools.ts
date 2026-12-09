import type { Migration } from './types'

export const migration: Migration = {
  // 外部 MCP 最近一次连接测试的工具清单与错误；改配置后由仓储清空重测。
  version: 23,
  sql: `
      ALTER TABLE mcp_servers ADD COLUMN tools_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE mcp_servers ADD COLUMN last_test_at INTEGER;
      ALTER TABLE mcp_servers ADD COLUMN last_error TEXT NOT NULL DEFAULT '';
    `
}
