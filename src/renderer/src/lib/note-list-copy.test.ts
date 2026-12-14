import { describe, expect, it } from 'vitest'
import { noteCountLabel, noteEmptyLabel, noteEndLabel, noteFooterHints } from './note-list-copy'

describe('noteCountLabel', () => {
  it('图谱态只显示关系图谱', () => {
    expect(
      noteCountLabel({ graphOpen: true, mode: 'browse', total: 120, visible: 60, searchLimit: 60 })
    ).toBe('关系图谱')
  })

  it('搜索态显示命中数，达到上限补 +', () => {
    expect(
      noteCountLabel({ graphOpen: false, mode: 'search', total: 12, visible: 12, searchLimit: 60 })
    ).toBe('命中 12')
    expect(
      noteCountLabel({ graphOpen: false, mode: 'search', total: 60, visible: 60, searchLimit: 60 })
    ).toBe('命中 60+')
  })

  it('浏览态显示总数与已载入数', () => {
    expect(
      noteCountLabel({ graphOpen: false, mode: 'browse', total: 120, visible: 60, searchLimit: 60 })
    ).toBe('共 120 条 · 已载入 60')
  })
})

describe('noteEndLabel', () => {
  it('还有下一页或一行都没有时不给 END', () => {
    expect(noteEndLabel({ hasMore: true, visible: 60, mode: 'browse', total: 120 })).toBeUndefined()
    expect(noteEndLabel({ hasMore: false, visible: 0, mode: 'browse', total: 0 })).toBeUndefined()
  })

  it('载入完毕按模式区分命中与共', () => {
    expect(noteEndLabel({ hasMore: false, visible: 12, mode: 'search', total: 12 })).toBe(
      '// END · 命中 12 条'
    )
    expect(noteEndLabel({ hasMore: false, visible: 120, mode: 'browse', total: 120 })).toBe(
      '// END · 共 120 条'
    )
  })
})

describe('noteEmptyLabel', () => {
  it('只有选中标签时才给空态文案', () => {
    expect(noteEmptyLabel(null)).toBeUndefined()
    expect(noteEmptyLabel('工作')).toBe('标签 #工作 下还没有笔记。')
  })
})

describe('noteFooterHints', () => {
  it('图谱态两行都换成图谱说明', () => {
    expect(noteFooterHints({ graphOpen: true, mode: 'browse', activeTag: null })).toEqual({
      left: '双链来自 [[笔记首行]]',
      right: '滚轮缩放 · 拖拽平移 · 点击打开笔记'
    })
  })

  it('搜索态提示模糊匹配回退', () => {
    expect(noteFooterHints({ graphOpen: false, mode: 'search', activeTag: '工作' }).right).toBe(
      '两字以内自动回退模糊匹配'
    )
  })

  it('浏览态按是否选中标签给排序说明，左行固定', () => {
    expect(noteFooterHints({ graphOpen: false, mode: 'browse', activeTag: '工作' })).toEqual({
      left: '本地 SQLite · trigram 全文索引',
      right: '标签 #工作 · 置顶优先'
    })
    expect(noteFooterHints({ graphOpen: false, mode: 'browse', activeTag: null }).right).toBe(
      '置顶优先 · 按更新时间排序'
    )
  })
})
