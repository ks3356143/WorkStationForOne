import { describe, expect, it } from 'vitest'
import { hasReplacementNoteDetail, scheduleNoteRowFocus } from './note-detail-focus'
import { createSearchSequence } from './note-search'

function element(id: string): Element {
  return { id } as Element
}

describe('hasReplacementNoteDetail', () => {
  it('旧详情卸载时已有替代详情则不抢回列表焦点', () => {
    const previous = element('previous')
    const replacement = element('replacement')
    const root = {
      querySelectorAll: () => [previous, replacement]
    } as unknown as ParentNode

    expect(hasReplacementNoteDetail(previous, root)).toBe(true)
  })

  it('普通关闭时没有替代详情仍允许恢复焦点', () => {
    const previous = element('previous')
    const root = {
      querySelectorAll: () => [previous]
    } as unknown as ParentNode

    expect(hasReplacementNoteDetail(previous, root)).toBe(false)
    expect(hasReplacementNoteDetail(null, root)).toBe(false)
  })
})

describe('scheduleNoteRowFocus', () => {
  it('新请求作废旧轮询（详情关闭重排时互不抢焦点）', () => {
    const first = {
      id: 'a',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const second = {
      id: 'b',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const rows: Record<string, unknown> = { a: first, b: second }
    const pending: Array<() => void> = []
    const sequence = createSearchSequence()
    let detailOpen = true
    const run = (id: string) =>
      scheduleNoteRowFocus({
        noteId: id,
        sequence,
        findRow: (key) => (rows[key] as HTMLElement | undefined) ?? null,
        isDetailOpen: () => detailOpen,
        schedule: (fn) => pending.push(fn)
      })

    run('a')
    expect(pending).toHaveLength(1)
    detailOpen = false
    run('b')
    expect(second.focused).toBe(true)
    while (pending.length) pending.shift()?.()
    expect(first.focused).toBe(false)
  })

  it('详情未关闭时持续等待重试，详情 DOM 移除后聚焦目标行；目标行被删时支持回退', () => {
    const target = {
      id: 'n1',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const fallback = {
      id: 'first',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const rows: Record<string, unknown> = { n1: target }
    const pending: Array<() => void> = []
    const sequence = createSearchSequence()
    let detailOpen = true
    scheduleNoteRowFocus({
      noteId: 'deleted-id',
      sequence,
      findRow: (id) =>
        (rows[id] as HTMLElement | undefined) ?? (fallback as unknown as HTMLElement),
      isDetailOpen: () => detailOpen,
      schedule: (fn) => pending.push(fn)
    })
    expect(fallback.focused).toBe(false)
    pending.shift()?.()
    expect(fallback.focused).toBe(false)
    detailOpen = false
    pending.shift()?.()
    expect(fallback.focused).toBe(true)
    expect(target.focused).toBe(false)
  })

  it('超过最大尝试次数后停止轮询不无限挂起', () => {
    const pending: Array<() => void> = []
    scheduleNoteRowFocus({
      noteId: 'never',
      sequence: createSearchSequence(),
      findRow: () => null,
      isDetailOpen: () => true,
      schedule: (fn) => pending.push(fn),
      maxAttempts: 5
    })
    for (let i = 0; i < 20; i++) pending.shift()?.()
    expect(pending).toHaveLength(0)
  })
})
