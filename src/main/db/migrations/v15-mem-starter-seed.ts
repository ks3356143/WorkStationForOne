import { MEM_STARTERS } from '@shared/mem-starters'
import { quoteIdentifier } from '../sql'
import type { Migration } from './types'

function sqlLiteral(value: string): string {
  return quoteIdentifier(value)
}

/**
 * v15：只给已有学习数据的库补 8 张管综起步卡。
 * 空库必须留给渲染层首次种子（16 英语二 + 8 管综），否则只会写进 8 张。
 */
function memStarterSeedSql(): string {
  return MEM_STARTERS.map((card) => {
    const offset = Math.trunc(card.dayOffset)
    return `INSERT OR IGNORE INTO learning_items
      (id, subject, title, source, notes, repetitions, interval_days, ease,
       next_review_on, active, created_at, updated_at)
    SELECT ${sqlLiteral(card.id)}, ${sqlLiteral(card.subject)}, ${sqlLiteral(card.title)},
      ${sqlLiteral(card.source)}, ${sqlLiteral(card.notes)},
      0, 0, 2.5, date('now', 'localtime', '+${offset} day'), 1,
      CAST(strftime('%s', 'now') AS INTEGER) * 1000,
      CAST(strftime('%s', 'now') AS INTEGER) * 1000
    WHERE EXISTS (SELECT 1 FROM learning_items);`
  }).join('\n')
}

export const migration: Migration = {
  // MEM 起步卡：现有库补 8 张管综卡；空库交给渲染层首次种子。
  version: 15,
  sql: memStarterSeedSql()
}
