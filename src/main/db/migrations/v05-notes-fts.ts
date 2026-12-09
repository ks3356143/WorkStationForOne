import type { Migration } from './types'

export const migration: Migration = {
  // 标签也进全文索引：否则同一个词因字数不同走 FTS 或 LIKE，结果会不一致。
  version: 5,
  sql: `
      DROP TRIGGER notes_fts_insert;
      DROP TRIGGER notes_fts_update;
      DROP TRIGGER notes_fts_delete;
      DROP TABLE notes_fts;

      CREATE VIRTUAL TABLE notes_fts USING fts5(
        title,
        body,
        tag,
        content='notes',
        content_rowid='rowid',
        tokenize='trigram'
      );

      CREATE TRIGGER notes_fts_insert AFTER INSERT ON notes BEGIN
        INSERT INTO notes_fts(rowid, title, body, tag)
        VALUES (new.rowid, new.title, new.body, new.tag);
      END;

      CREATE TRIGGER notes_fts_update AFTER UPDATE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, body, tag)
        VALUES ('delete', old.rowid, old.title, old.body, old.tag);
        INSERT INTO notes_fts(rowid, title, body, tag)
        VALUES (new.rowid, new.title, new.body, new.tag);
      END;

      CREATE TRIGGER notes_fts_delete AFTER DELETE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, body, tag)
        VALUES ('delete', old.rowid, old.title, old.body, old.tag);
      END;

      INSERT INTO notes_fts(notes_fts) VALUES('rebuild');
    `
}
