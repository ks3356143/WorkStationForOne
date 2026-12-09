import type { Migration } from './types'

export const migration: Migration = {
  // 内置数据工具的单独开关：只记录被关闭的工具，缺行即视为启用。
  version: 29,
  sql: `
      CREATE TABLE builtin_tool_settings (
        name TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        updated_at INTEGER NOT NULL
      );
    `
}
