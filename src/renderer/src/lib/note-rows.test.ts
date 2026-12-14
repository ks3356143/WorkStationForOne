import { describe, expect, it } from 'vitest'
import type { NoteRecord, NoteSearchHit } from '@shared/ipc'
import { hitsToRows, memorySearchRows, notesToRows, toggleRowPin } from './note-rows'

const note = (over: Partial<NoteRecord> = {}): NoteRecord => ({
  id: 'n1',
  text: '今天读了 SQLite 的 WAL',
  time: '2026-12-14 09:00',
  ...over
})

describe('notesToRows', () => {
  it('pinned 缺省与 false 都归一为 false，只有 true 才是置顶', () => {
    const rows = notesToRows([
      note(),
      note({ id: 'n2', pinned: false }),
      note({ id: 'n3', pinned: true })
    ])
    expect(rows.map((row) => row.pinned)).toEqual([false, false, true])
  })

  it('只保留列表需要的字段，tag 缺省保持 undefined', () => {
    expect(notesToRows([note()])[0]).toEqual({
      id: 'n1',
      text: '今天读了 SQLite 的 WAL',
      time: '2026-12-14 09:00',
      tag: undefined,
      pinned: false
    })
  })
})

describe('hitsToRows', () => {
  it('搜索命中带服务端给的 snippet', () => {
    const hit: NoteSearchHit = { ...note(), snippet: '…WAL…' }
    expect(hitsToRows([hit])[0].snippet).toBe('…WAL…')
  })
})

describe('memorySearchRows', () => {
  it('大小写不敏感，snippet 用正文本身', () => {
    const rows = memorySearchRows([note(), note({ id: 'n2', text: '别的笔记' })], 'sqlite')
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe('n1')
    expect(rows[0].snippet).toBe('今天读了 SQLite 的 WAL')
  })

  it('查询两侧空白被剥掉', () => {
    expect(memorySearchRows([note()], '  sqlite  ')).toHaveLength(1)
  })

  it('没有命中时返回空数组', () => {
    expect(memorySearchRows([note()], '不存在')).toEqual([])
  })
})

describe('toggleRowPin', () => {
  it('只翻转目标行，其它行保持同一引用，原数组不被改写', () => {
    const rows = notesToRows([note(), note({ id: 'n2' })])
    const next = toggleRowPin(rows, 'n1')
    expect(next[0].pinned).toBe(true)
    expect(next[1]).toBe(rows[1])
    expect(rows[0].pinned).toBe(false)
  })

  it('再翻一次回到原来的置顶状态', () => {
    const rows = notesToRows([note({ pinned: true })])
    expect(toggleRowPin(rows, 'n1')[0].pinned).toBe(false)
    expect(toggleRowPin(toggleRowPin(rows, 'n1'), 'n1')[0].pinned).toBe(true)
  })
})
