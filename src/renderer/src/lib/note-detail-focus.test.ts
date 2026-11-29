import { describe, expect, it } from 'vitest'
import { hasReplacementNoteDetail } from './note-detail-focus'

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
