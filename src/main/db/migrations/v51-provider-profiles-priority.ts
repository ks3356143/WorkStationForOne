import type { Migration } from './types'

export const migration: Migration = {
  // Provider 路由：备用降级顺序 knob，越小越优先；默认 0 按创建时间兜底。
  version: 51,
  sql: `
      ALTER TABLE provider_profiles ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
    `
}
