import type { Migration } from './types'

export const migration: Migration = {
  // MCP 工具级权限：allow 自动批准、ask 走审批卡、deny 直接拒绝。
  // 测试连接时同步工具元数据；改 Server 配置会清空旧工具。
  version: 24,
  sql: `
      CREATE TABLE mcp_server_tools (
        server_id TEXT NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        read_only INTEGER NOT NULL DEFAULT 0 CHECK (read_only IN (0, 1)),
        approval TEXT NOT NULL DEFAULT 'ask' CHECK (approval IN ('allow', 'ask', 'deny')),
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (server_id, name)
      );
    `
}
