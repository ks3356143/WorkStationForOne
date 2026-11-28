import { describe, expect, it } from 'vitest'
import { nextTabIndex } from './animated-tabs'

describe('animated tabs keyboard model', () => {
  it('左右键循环并跳过禁用项', () => {
    expect(nextTabIndex(0, 4, 'ArrowRight', [false, true, false, false])).toBe(2)
    expect(nextTabIndex(2, 4, 'ArrowLeft', [false, true, false, false])).toBe(0)
    expect(nextTabIndex(3, 4, 'ArrowRight', [false, true, false, false])).toBe(0)
  })

  it('Home/End 跳到首尾可用项，未知键保持当前位置', () => {
    expect(nextTabIndex(2, 4, 'Home', [false, false, false, false])).toBe(0)
    expect(nextTabIndex(1, 4, 'End', [false, false, false, false])).toBe(3)
    expect(nextTabIndex(1, 4, 'Enter', [false, false, false, false])).toBe(1)
    expect(nextTabIndex(1, 3, 'Home', [true, true, true])).toBe(1)
  })
})
