import type { Migration } from './types'

export const migration: Migration = {
  // 导入历史标记：app 为本应用产生，import 为外部 CLI JSONL 只读导入。
  version: 26,
  sql: `
      ALTER TABLE agent_messages ADD COLUMN origin TEXT NOT NULL DEFAULT 'app';
    `
}
