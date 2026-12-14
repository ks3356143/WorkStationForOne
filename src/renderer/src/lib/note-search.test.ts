import { describe, expect, it } from 'vitest'
import { createSearchSequence, planNoteSearch } from './note-search'

describe('planNoteSearch', () => {
  it('空查询与纯空白都回浏览态', () => {
    expect(planNoteSearch('', true)).toEqual({ kind: 'browse' })
    expect(planNoteSearch('   ', true)).toEqual({ kind: 'browse' })
    expect(planNoteSearch('', false)).toEqual({ kind: 'browse' })
  })

  it('没有 preload 桥时走本地模糊匹配', () => {
    expect(planNoteSearch('  SQLite  ', false)).toEqual({ kind: 'memory', query: 'SQLite' })
  })

  it('有桥时走远端搜索，query 去空白但保留大小写', () => {
    expect(planNoteSearch('  SQLite  ', true)).toEqual({ kind: 'remote', query: 'SQLite' })
  })
})

describe('createSearchSequence', () => {
  it('next 递增，只有最新 token 是当前', () => {
    const seq = createSearchSequence()
    const first = seq.next()
    expect(seq.isCurrent(first)).toBe(true)
    const second = seq.next()
    expect(second).toBeGreaterThan(first)
    expect(seq.isCurrent(first)).toBe(false)
    expect(seq.isCurrent(second)).toBe(true)
  })

  it('invalidate 作废在途 token（清空查询时用）', () => {
    const seq = createSearchSequence()
    const token = seq.next()
    seq.invalidate()
    expect(seq.isCurrent(token)).toBe(false)
  })

  it('invalidate 之后的新搜索仍然有效', () => {
    const seq = createSearchSequence()
    seq.next()
    seq.invalidate()
    const fresh = seq.next()
    expect(seq.isCurrent(fresh)).toBe(true)
  })
})
