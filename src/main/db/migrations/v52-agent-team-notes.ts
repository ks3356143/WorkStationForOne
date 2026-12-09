import type { Migration } from './types'

export const migration: Migration = {
  // 多智能体编排地基：会话按 team_id 分组，团队共享一块黑板（消息式协作）。
  version: 52,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN team_id TEXT NOT NULL DEFAULT '';
      CREATE TABLE agent_team_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        team_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX idx_team_notes ON agent_team_notes (team_id, created_at);
    `
}
