import type { Migration } from './types'

export const migration: Migration = {
  version: 11,
  sql: `
      CREATE TABLE audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        domain TEXT NOT NULL,
        action TEXT NOT NULL,
        target_id TEXT,
        title TEXT,
        source TEXT NOT NULL DEFAULT 'ui',
        detail TEXT
      );

      CREATE INDEX idx_audit_at ON audit_log(at DESC);
      CREATE INDEX idx_audit_target ON audit_log(domain, target_id);
    `
}
