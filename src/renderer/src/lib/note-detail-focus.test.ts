import { describe, expect, it } from 'vitest'
import { createSearchSequence } from './note-search'
import { hasReplacementNoteDetail, scheduleNoteRowFocus } from './note-detail-focus'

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
    const root = { querySelectorAll: () => [previous] } as unknown as ParentNode

    expect(hasReplacementNoteDetail(previous, root)).toBe(false)
    expect(hasReplacementNoteDetail(null, root)).toBe(false)
  })
})

describe('scheduleNoteRowFocus', () => {
  function setup(initialRows: Record<string, { id: string; focused: boolean }>) {
    const rows = { ...initialRows }
    const pending: Array<() => void> = []
    const sequence = createSearchSequence()
    let detailOpen = false
    const flushNext = () => {
      const next = pending.shift()
      if (next) next()
    }
    const call = (noteId: string) =>
      scheduleNoteRowFocus({
        noteId,
        sequence,
        findRow: (id) => (rows[id] as unknown as HTMLElement) ?? null,
        isDetailOpen: () => detailOpen,
        schedule: (fn) => pending.push(fn)
      })
    return {
      rows,
      sequence,
      pending,
      flushNext,
      call,
      setDetailOpen: (v: boolean) => {
        detailOpen = v
      }
    }
  }

  it('新打开的详情 / 新焦点请求作废上一次仍在排队的轮询，不会抢焦点到新行', () => {
    const first = {
      id: 'graph-note',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const second = {
      id: 'list-note',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const env = setup({ 'graph-note': first, 'list-note': second })

    // 片段 13 关闭图谱笔记：详情还在退场，第一次尝试因 detailOpen 入队重试
    env.setDetailOpen(true)
    env.call('graph-note')
    expect(first.focused).toBe(false)

    // 片段 14 打开列表第一篇详情（即使目标行不是第一篇），旧轮询必须作废
    env.setDetailOpen(false)
    env.call('list-note')
    expect(second.focused).toBe(true)
    expect(first.focused).toBe(false)

    env.flushNext()
    expect(first.focused).toBe(false)
  })

  it('详情尚未关闭时持续重试，详情关闭后聚焦目标行', () => {
    const target = {
      id: 'n1',
      focused: false,
      focus() {
        this.focused = true
      }
    }
    const env = setup({ n1: target })
    env.setDetailOpen(true)
    env.call('n1')
    expect(target.focused).toBe(false)
    env.flushNext()
    expect(target.focused).toBe(false)
    env.setDetailOpen(false)
    env.flushNext()
    expect(target.focused).toBe(true)
  })

  it('超过最大尝试次数后停止轮询，不无限挂起', () => {
    const env = setup({})
    env.setDetailOpen(true)
    env.call('missing')
    expect(env.pending).toHaveLength(1)
    for (let i = 0; i < 25; i++) env.flushNext()
    expect(env.pending).toHaveLength(0)
  })
})
