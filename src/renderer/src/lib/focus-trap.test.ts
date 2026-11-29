import { describe, expect, it, vi } from 'vitest'
import { nextTabbable } from './focus-trap'

describe('nextTabbable', () => {
  it('首项 Shift+Tab 与末项 Tab 循环到另一端', () => {
    const first = { focus: vi.fn() } as unknown as HTMLElement
    const last = { focus: vi.fn() } as unknown as HTMLElement
    expect(nextTabbable([first, last], first, true)).toBe(last)
    expect(nextTabbable([first, last], last, false)).toBe(first)
  })

  it('焦点在外部时进入首个或最后一个可聚焦元素', () => {
    const first = { focus: vi.fn() } as unknown as HTMLElement
    const last = { focus: vi.fn() } as unknown as HTMLElement
    expect(nextTabbable([first, last], null, false)).toBe(first)
    expect(nextTabbable([first, last], null, true)).toBe(last)
  })

  it('中间位置保持浏览器默认 Tab 顺序', () => {
    const first = { focus: vi.fn() } as unknown as HTMLElement
    const middle = { focus: vi.fn() } as unknown as HTMLElement
    const last = { focus: vi.fn() } as unknown as HTMLElement
    expect(nextTabbable([first, middle, last], middle, false)).toBeNull()
  })
})
