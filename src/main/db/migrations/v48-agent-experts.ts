import type { Migration } from './types'

export const migration: Migration = {
  // 专家：人设 + 工具组合的可切换打包。内置不入库，自定义 builtin=0；
  // 会话级人设快照随会话保存；专家市场源复用插件源的克隆 / 白名单语义。
  version: 48,
  sql: `
      CREATE TABLE agent_experts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        persona TEXT NOT NULL,
        tools_json TEXT NOT NULL DEFAULT '[]',
        builtin INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1)),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      ALTER TABLE agent_sessions ADD COLUMN persona TEXT NOT NULL DEFAULT '';

      CREATE TABLE expert_sources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        url TEXT NOT NULL,
        ref TEXT NOT NULL DEFAULT '',
        root TEXT NOT NULL,
        last_synced_at INTEGER,
        last_error TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `
}
