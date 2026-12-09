import type { Migration } from './types'

export const migration: Migration = {
  // 离线本地模型：只允许回环地址的 OpenAI 兼容端点，用于会话摘要；默认关闭。
  version: 53,
  sql: `
      CREATE TABLE local_model_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        base_url TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT '',
        enabled INTEGER NOT NULL DEFAULT 0
      );
    `
}
