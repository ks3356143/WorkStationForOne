import type { Migration } from './types'

export const migration: Migration = {
  // 评估落痕：每回合的工具调用序列与用户审批决策，供 eval 评分卡复算。
  // decision=observed 为工具调用落痕；allow/deny 为用户审批决策（kind=approval）。
  version: 49,
  sql: `
      CREATE TABLE agent_tool_calls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        tool_name TEXT NOT NULL,
        kind TEXT NOT NULL,
        decision TEXT NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE INDEX idx_tool_calls_run ON agent_tool_calls (run_id, seq);
    `
}
