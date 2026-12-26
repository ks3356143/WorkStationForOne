import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestDiffScroll, subscribeDiffScroll } from './session-nav-events'

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.()
})

function listen(fn: (sessionId: string) => void) {
  const off = subscribeDiffScroll(fn)
  cleanups.push(off)
  return off
}

describe('session-nav-events', () => {
  it('向所有订阅者广播目标会话 id', () => {
    const first = vi.fn()
    const second = vi.fn()
    listen(first)
    listen(second)
    requestDiffScroll('s-1')
    expect(first).toHaveBeenCalledWith('s-1')
    expect(second).toHaveBeenCalledWith('s-1')
  })

  it('退订后不再收到请求', () => {
    const listener = vi.fn()
    const off = listen(listener)
    off()
    requestDiffScroll('s-2')
    expect(listener).not.toHaveBeenCalled()
  })

  it('无订阅者时请求不抛错', () => {
    expect(() => requestDiffScroll('s-3')).not.toThrow()
  })

  it('单个订阅者抛错不影响其它订阅者', () => {
    const bad = vi.fn(() => {
      throw new Error('boom')
    })
    const good = vi.fn()
    listen(bad)
    listen(good)
    expect(() => requestDiffScroll('s-4')).not.toThrow()
    expect(good).toHaveBeenCalledWith('s-4')
  })
})

import { consumePendingDiffScroll, requestDiffScroll as requestPending } from './session-nav-events'

describe('pending diff scroll retention', () => {
  it('无订阅者时请求被暂存，由稍后挂载的会话消费一次', () => {
    requestPending('s-pending-1')
    expect(consumePendingDiffScroll('s-other')).toBe(false)
    expect(consumePendingDiffScroll('s-pending-1')).toBe(true)
    // 消费一次后不再重复触发
    expect(consumePendingDiffScroll('s-pending-1')).toBe(false)
  })

  it('新的请求覆盖旧的暂存请求', () => {
    requestPending('s-pending-2')
    requestPending('s-pending-3')
    expect(consumePendingDiffScroll('s-pending-2')).toBe(false)
    expect(consumePendingDiffScroll('s-pending-3')).toBe(true)
  })
})
