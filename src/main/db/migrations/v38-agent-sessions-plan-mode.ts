import type { Migration } from './types'

export const migration: Migration = {
  // 计划模式：只读调查并给出方案，执行前不写文件。
  version: 38,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN plan_mode INTEGER NOT NULL DEFAULT 0;
    `
}
