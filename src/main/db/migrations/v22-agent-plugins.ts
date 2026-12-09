import type { Migration } from './types'

export const migration: Migration = {
  // 能力中心：Claude 插件索引、应用私有 MCP Server 与加密的 env / header 值。
  // 只存应用自己的安装记录，不映射 ~/.claude 或 ~/.codex 的全局配置。
  version: 22,
  sql: `
      CREATE TABLE agent_plugins (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        version TEXT NOT NULL DEFAULT '',
        marketplace TEXT NOT NULL DEFAULT '',
        install_path TEXT NOT NULL,
        components TEXT NOT NULL DEFAULT '[]',
        has_hooks INTEGER NOT NULL DEFAULT 0 CHECK (has_hooks IN (0, 1)),
        has_mcp INTEGER NOT NULL DEFAULT 0 CHECK (has_mcp IN (0, 1)),
        enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
        trusted INTEGER NOT NULL DEFAULT 0 CHECK (trusted IN (0, 1)),
        installed_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE mcp_servers (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        transport TEXT NOT NULL CHECK (transport IN ('stdio', 'http')),
        command TEXT NOT NULL DEFAULT '',
        args_json TEXT NOT NULL DEFAULT '[]',
        url TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('catalog', 'manual')),
        catalog_id TEXT NOT NULL DEFAULT '',
        version TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
        trusted INTEGER NOT NULL DEFAULT 0 CHECK (trusted IN (0, 1)),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE mcp_server_secrets (
        server_id TEXT NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK (kind IN ('env', 'header')),
        key TEXT NOT NULL,
        value_encrypted BLOB NOT NULL,
        PRIMARY KEY (server_id, kind, key)
      );
    `
}
