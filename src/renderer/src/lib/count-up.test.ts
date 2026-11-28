import { afterEach, describe, expect, it, vi } from 'vitest'
import { countUpValue, easeOutCubic, useCountUp } from './count-up'

const hookState = vi.hoisted(() => ({ value: 0, initialized: false, runEffects: true }))

vi.mock('react', () => ({
  useEffect: (effect: () => undefined | (() => void)) => {
    if (hookState.runEffects) effect()
  },
  useRef: (initial: number) => ({ current: initial }),
  useState: (initial: number | (() => number)) => {
    if (!hookState.initialized) {
      hookState.value = typeof initial === 'function' ? initial() : initial
      hookState.initialized = true
    }
    return [
      hookState.value,
      (next: number) => {
        hookState.value = next
      }
    ]
  }
}))

afterEach(() => {
  vi.unstubAllGlobals()
  hookState.value = 0
  hookState.initialized = false
  hookState.runEffects = true
})

describe('easeOutCubic', () => {
  it('端点为 0 和 1', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
  })
  it('中点 0.875', () => {
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5)
  })
  it('夹住越界输入', () => {
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(2)).toBe(1)
  })
})

describe('countUpValue', () => {
  it('起止取整', () => {
    expect(countUpValue(0, 100, 0)).toBe(0)
    expect(countUpValue(0, 100, 1)).toBe(100)
  })
  it('中点按缓动插值', () => {
    expect(countUpValue(0, 100, 0.5)).toBe(88)
  })
  it('单调递增', () => {
    let prev = -1
    for (let t = 0; t <= 1.0001; t += 0.1) {
      const v = countUpValue(0, 50, t)
      expect(v).toBeGreaterThanOrEqual(prev)
      prev = v
    }
  })
})

describe('useCountUp', () => {
  function stubMotionOff(): void {
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: false }))
    })
    vi.stubGlobal('document', { querySelector: vi.fn(() => ({})) })
  }

  it('motion-off 时首次渲染直接显示目标值', () => {
    stubMotionOff()
    hookState.runEffects = false

    expect(useCountUp(42)).toBe(42)
  })

  it('motion-off 时不请求动画帧', () => {
    stubMotionOff()
    const requestAnimationFrame = vi.fn(() => 1)
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)

    expect(useCountUp(42)).toBe(42)
    expect(requestAnimationFrame).not.toHaveBeenCalled()
  })

  it('运行中关闭动效时立即取消并显示目标值', () => {
    stubMotionOff()
    const querySelector = vi.mocked(document.querySelector)
    querySelector.mockReturnValue(null)
    let tick: FrameRequestCallback | undefined
    const requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
      tick = callback
      return 7
    })
    const cancelAnimationFrame = vi.fn()
    vi.stubGlobal('performance', { now: () => 0 })
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)

    expect(useCountUp(42, 600)).toBe(0)
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1)

    querySelector.mockReturnValue({} as Element)
    tick?.(300)

    expect(hookState.value).toBe(42)
    expect(cancelAnimationFrame).toHaveBeenCalledWith(7)
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
  })
})
