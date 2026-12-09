import type { Migration } from './types'

export const migration: Migration = {
  version: 57,
  sql: `
      ALTER TABLE agent_sessions
        ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL;
      CREATE INDEX idx_agent_sessions_task
        ON agent_sessions(task_id, updated_at DESC);
    `
}
