import type { Migration } from './types'

export const migration: Migration = {
  // 远程 MCP 的 OAuth：认证方式与授权状态分表存，Token 仍是 safeStorage 加密 BLOB。
  // 旧 Server 一律 headers，行为不变；OAuth 记录随 Server 删除。
  version: 31,
  sql: `
      ALTER TABLE mcp_servers ADD COLUMN auth TEXT NOT NULL DEFAULT 'headers'
        CHECK (auth IN ('headers', 'oauth'));

      CREATE TABLE mcp_oauth (
        server_id TEXT PRIMARY KEY REFERENCES mcp_servers(id) ON DELETE CASCADE,
        issuer TEXT NOT NULL DEFAULT '',
        resource TEXT NOT NULL DEFAULT '',
        client_id TEXT NOT NULL DEFAULT '',
        client_secret_encrypted BLOB,
        authorization_endpoint TEXT NOT NULL DEFAULT '',
        token_endpoint TEXT NOT NULL DEFAULT '',
        registration_endpoint TEXT NOT NULL DEFAULT '',
        scopes TEXT NOT NULL DEFAULT '',
        token_endpoint_auth_method TEXT NOT NULL DEFAULT 'none',
        access_token_encrypted BLOB,
        refresh_token_encrypted BLOB,
        expires_at INTEGER,
        last_error TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      );
    `
}
