import type { Migration } from './types'

export const migration: Migration = {
  // 首选用途说明：只进入首选分组，每轮提示词都带，所以存清洗后的短文本。
  version: 44,
  sql: `
      ALTER TABLE agent_tool_prefs
        ADD COLUMN note TEXT NOT NULL DEFAULT '';
    `
}
