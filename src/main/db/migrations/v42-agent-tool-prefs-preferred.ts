import type { Migration } from './types'

export const migration: Migration = {
  // 首选标记：提示词里分成「首选 / 其它启用」，首选优先于 CLI 原生工具。
  version: 42,
  sql: `
      ALTER TABLE agent_tool_prefs
        ADD COLUMN preferred INTEGER NOT NULL DEFAULT 0 CHECK (preferred IN (0, 1));
    `
}
