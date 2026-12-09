import type { Migration } from './types'

export const migration: Migration = {
  // 工作区预设与 Agent 用量；用量记录独立于会话，避免删会话丢历史。
  version: 25,
  sql: `
      CREATE TABLE agent_presets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        agent TEXT NOT NULL CHECK (agent IN ('claude', 'codex')),
        workspace TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE agent_runs (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        finished_at INTEGER,
        ok INTEGER,
        cancelled INTEGER NOT NULL DEFAULT 0 CHECK (cancelled IN (0, 1)),
        cost_usd REAL,
        duration_ms INTEGER,
        turns INTEGER
      );

      CREATE INDEX idx_agent_runs_started ON agent_runs(started_at DESC);
    `
}
