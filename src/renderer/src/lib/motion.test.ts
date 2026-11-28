import { afterEach, describe, expect, it, vi } from 'vitest'
import * as motion from './motion'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('directionFromIndex', () => {
  it('索引变小时返回上一个方向', () => {
    expect(motion.directionFromIndex(2, 0)).toBe(-1)
  })

  it('索引不变时返回无方向', () => {
    expect(motion.directionFromIndex(2, 2)).toBe(0)
  })

  it('索引变大时返回下一个方向', () => {
    expect(motion.directionFromIndex(0, 3)).toBe(1)
  })
})

describe('directionX', () => {
  it('按方向计算默认位移', () => {
    expect(motion.directionX(-1)).toBe(-36)
    expect(motion.directionX(0)).toBe(0)
    expect(motion.directionX(1)).toBe(36)
  })

  it('使用自定义距离', () => {
    expect(motion.directionX(-1, 12)).toBe(-12)
    expect(motion.directionX(0, 12)).toBe(0)
    expect(motion.directionX(1, 12)).toBe(12)
  })
})

describe('directionContentVariants', () => {
  it('上一个方向从左侧进入并向右侧退出', () => {
    expect(motion.directionContentVariants(-1)).toEqual({
      initial: { opacity: 0, x: -36 },
      animate: { opacity: 1, x: 0 },
      exit: { opacity: 0, x: 36 }
    })
  })

  it('下一个方向从右侧进入并向左侧退出', () => {
    expect(motion.directionContentVariants(1)).toEqual({
      initial: { opacity: 0, x: 36 },
      animate: { opacity: 1, x: 0 },
      exit: { opacity: 0, x: -36 }
    })
  })

  it('无方向时只淡入淡出', () => {
    expect(motion.directionContentVariants(0)).toEqual({
      initial: { opacity: 0, x: 0 },
      animate: { opacity: 1, x: 0 },
      exit: { opacity: 0, x: 0 }
    })
  })

  it('进退场都使用自定义距离', () => {
    expect(motion.directionContentVariants(1, 18)).toEqual({
      initial: { opacity: 0, x: 18 },
      animate: { opacity: 1, x: 0 },
      exit: { opacity: 0, x: -18 }
    })
  })
})

describe('motionDisabled', () => {
  it('系统偏好减少动效时禁用', () => {
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: true }))
    })
    vi.stubGlobal('document', { querySelector: vi.fn(() => null) })

    expect(motion.motionDisabled()).toBe(true)
  })

  it('应用开启 motion-off 时禁用', () => {
    const querySelector = vi.fn(() => ({}))
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: false }))
    })
    vi.stubGlobal('document', { querySelector })

    expect(motion.motionDisabled()).toBe(true)
    expect(querySelector).toHaveBeenCalledWith('.w1.motion-off')
  })

  it('系统和应用都允许动效时启用', () => {
    vi.stubGlobal('window', {
      matchMedia: vi.fn(() => ({ matches: false }))
    })
    vi.stubGlobal('document', { querySelector: vi.fn(() => null) })

    expect(motion.motionDisabled()).toBe(false)
  })

  it('没有 window 时不禁用动效', () => {
    vi.stubGlobal('window', undefined)
    vi.stubGlobal('document', { querySelector: vi.fn(() => ({})) })

    expect(motion.motionDisabled()).toBe(false)
  })
})
