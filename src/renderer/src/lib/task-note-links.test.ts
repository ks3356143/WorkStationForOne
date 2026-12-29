import { describe, expect, it } from 'vitest'
import { MAX_NOTE_LINKS, parseNoteLinkTitles, pickExactNoteMatch } from './task-note-links'

function hit(id: string, text: string) {
  return { id, text, time: '10:00', snippet: '' }
}

describe('parseNoteLinkTitles', () => {
  it('提取 [[标题]]、去空白、去空串并按首次出现去重', () => {
    expect(parseNoteLinkTitles('先看 [[ 目标笔记 ]]，再看 [[第二篇]]，重复 [[目标笔记]]')).toEqual([
      '目标笔记',
      '第二篇'
    ])
  })

  it('忽略跨行、未闭合与空标记', () => {
    expect(parseNoteLinkTitles('[[\n跨行]] [[]] [[   ]] [[未闭合')).toEqual([])
  })

  it('单条标题最长 200 字符，超出截断到上限数量', () => {
    const many = Array.from({ length: MAX_NOTE_LINKS + 5 }, (_, i) => `[[笔记${i}]]`).join(' ')
    expect(parseNoteLinkTitles(many)).toHaveLength(MAX_NOTE_LINKS)
    expect(parseNoteLinkTitles(`[[${'x'.repeat(500)}]]`)[0]).toHaveLength(200)
  })
})

describe('pickExactNoteMatch', () => {
  it('首行精确命中唯一一篇时返回 ok', () => {
    const result = pickExactNoteMatch(
      [hit('n1', '目标笔记\n正文里提到目标笔记'), hit('n2', '另一篇')],
      '目标笔记'
    )
    expect(result).toMatchObject({ status: 'ok', note: { id: 'n1' } })
  })

  it('首行不精确相等（仅正文包含）时视为未命中', () => {
    const result = pickExactNoteMatch([hit('n1', '标题不同\n正文提到 目标笔记')], '目标笔记')
    expect(result.status).toBe('missing')
  })

  it('多篇同名时返回 ambiguous 并带出全部候选', () => {
    const result = pickExactNoteMatch(
      [hit('n1', '同名笔记'), hit('n2', '同名笔记\n正文'), hit('n3', '别的')],
      '同名笔记'
    )
    expect(result.status).toBe('ambiguous')
    if (result.status === 'ambiguous') {
      expect(result.matches.map((item) => item.id)).toEqual(['n1', 'n2'])
    }
  })

  it('空标题或无命中返回 missing', () => {
    expect(pickExactNoteMatch([], '任何').status).toBe('missing')
    expect(pickExactNoteMatch([hit('n1', 'x')], '   ').status).toBe('missing')
  })
})

import { resolveActiveLinkTrigger } from './task-note-links'

describe('resolveActiveLinkTrigger（光标移动同步）', () => {
  it('光标移出当前 [[ 触发区间（移到 [[ 之前或跨行）时返回 null 关闭候选', () => {
    const text = '参考 [[任务\n第二行'
    const active = { trigger: { start: 3, query: '任务' }, caret: 6 }
    expect(resolveActiveLinkTrigger(text, 1, active)).toBeNull()
    expect(resolveActiveLinkTrigger(text, 9, active)).toBeNull()
  })

  it('光标仍在原 [[ 触发区间内移动时更新 caret', () => {
    const text = '参考 [[任务 后缀'
    const active = { trigger: { start: 3, query: '任务' }, caret: 8 }
    const next = resolveActiveLinkTrigger(text, 6, active)
    expect(next?.trigger.start).toBe(3)
    expect(next?.caret).toBe(6)
  })
})
