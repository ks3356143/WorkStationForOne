import type { Migration } from './types'

export const migration: Migration = {
  // 检查点：回合前文件快照；files 只存工作区相对路径与原内容。
  version: 39,
  sql: `
      CREATE TABLE agent_checkpoints (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
        run_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        files_json TEXT NOT NULL,
        restored_at INTEGER,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_agent_checkpoints_session
        ON agent_checkpoints(session_id, created_at DESC);
    `
}
