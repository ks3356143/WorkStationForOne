import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RollingNumber } from './RollingNumber'

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function markupTextContent(html: string): string {
  return html.replace(/<[^>]+>/g, '')
}

function instanceText(instance: ReactTestInstance | string): string {
  return typeof instance === 'string' ? instance : instance.children.map(instanceText).join('')
}

function rollingWindows(renderer: ReactTestRenderer): ReactTestInstance[] {
  return renderer.root.findAllByProps({ className: 'w1-rolling-window' })
}

function reelDigits(renderer: ReactTestRenderer): number[] {
  return renderer.root
    .findAllByProps({ className: 'w1-rolling-reel' })
    .map((reel) => reel.props.style['--rolling-digit'])
}

describe('RollingNumber', () => {
  it('DOM 文本恰为格式化值，视觉 reel 对辅助技术隐藏', () => {
    const html = renderToStaticMarkup(
      createElement(RollingNumber, { value: 1230, format: () => '12:30 分' })
    )

    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="12:30 分"')
    expect(markupTextContent(html)).toBe('12:30 分')
    expect(html.match(/class="w1-rolling-window"/g)).toHaveLength(4)
    expect(html.match(/class="w1-rolling-window" aria-hidden="true"/g)).toHaveLength(4)
    expect(html.match(/class="w1-rolling-reel"/g)).toHaveLength(4)
    expect(html).toContain('class="w1-rolling-static" aria-hidden="true">:</span>')
  })

  it('每位保留空视觉 reel 并通过 CSS 变量指定当前数字', () => {
    const html = renderToStaticMarkup(createElement(RollingNumber, { value: 307 }))

    expect(html.match(/class="w1-rolling-reel"/g)).toHaveLength(3)
    expect(html).not.toContain('w1-rolling-digit')
    expect(html).toContain('--rolling-digit:3')
    expect(html).toContain('--rolling-digit:0')
    expect(html).toContain('--rolling-digit:7')
    expect(markupTextContent(html)).toBe('307')
  })

  it('默认 450ms，低位先动且总错峰不超过 40ms', () => {
    const html = renderToStaticMarkup(createElement(RollingNumber, { value: 1234 }))
    const delays = [...html.matchAll(/transition-delay:([\d.]+)ms/g)].map((match) =>
      Number(match[1])
    )

    expect(delays).toHaveLength(4)
    expect(delays[0]).toBeCloseTo(40)
    expect(delays[1]).toBeGreaterThan(delays[2])
    expect(delays[2]).toBeGreaterThan(delays[3])
    expect(delays[3]).toBe(0)
    expect(Math.max(...delays)).toBeLessThanOrEqual(40)
    expect(html.match(/transition-duration:450ms/g)).toHaveLength(4)
  })

  it('支持自定义时长、格式与类名', () => {
    const html = renderToStaticMarkup(
      createElement(RollingNumber, {
        value: 1020,
        format: (value) => `${value.toLocaleString('en-US')} 分`,
        className: 'w1-focus-time',
        duration: 0.2
      })
    )

    expect(html).toContain('class="w1-rolling w1-focus-time"')
    expect(html).toContain('aria-label="1,020 分"')
    expect(html.match(/transition-duration:200ms/g)).toHaveLength(4)
  })

  it('motion-off 时取消过渡直接显示终态', () => {
    vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: false })) })
    vi.stubGlobal('document', { querySelector: vi.fn(() => ({})) })

    const html = renderToStaticMarkup(createElement(RollingNumber, { value: 42 }))

    expect(html.match(/transition-duration:0ms/g)).toHaveLength(2)
    expect(html).toContain('--rolling-digit:4')
    expect(html).toContain('--rolling-digit:2')
  })

  it('真实 rerender 9→19 时复用个位实例并新增十位', () => {
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(createElement(RollingNumber, { value: 9 }))
    })
    const ones = rollingWindows(renderer)[0]
    expect(instanceText(renderer.root.findByProps({ role: 'img' }))).toBe('9')

    act(() => {
      renderer.update(createElement(RollingNumber, { value: 19 }))
    })

    const windows = rollingWindows(renderer)
    expect(instanceText(renderer.root.findByProps({ role: 'img' }))).toBe('19')
    expect(windows).toHaveLength(2)
    expect(windows[1]).toBe(ones)
    expect(windows[0]).not.toBe(ones)
    expect(reelDigits(renderer)).toEqual([1, 9])
    act(() => renderer.unmount())
  })

  it('真实 rerender -1.2→-12.3 时复用数字位并对齐新增十位', () => {
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(createElement(RollingNumber, { value: -1.2 }))
    })
    const before = rollingWindows(renderer)

    act(() => {
      renderer.update(createElement(RollingNumber, { value: -12.3 }))
    })

    const after = rollingWindows(renderer)
    expect(instanceText(renderer.root.findByProps({ role: 'img' }))).toBe('-12.3')
    expect(after).toHaveLength(3)
    expect(after[1]).toBe(before[0])
    expect(after[2]).toBe(before[1])
    expect(after[0]).not.toBe(before[0])
    expect(reelDigits(renderer)).toEqual([1, 2, 3])
    act(() => renderer.unmount())
  })

  it('真实 rerender 59:59→01:00 时四个数字位实例全部保持稳定', () => {
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(createElement(RollingNumber, { value: 3599, format: formatClock }))
    })
    const before = rollingWindows(renderer)

    act(() => {
      renderer.update(createElement(RollingNumber, { value: 60, format: formatClock }))
    })

    const after = rollingWindows(renderer)
    expect(instanceText(renderer.root.findByProps({ role: 'img' }))).toBe('01:00')
    expect(after).toHaveLength(4)
    for (let index = 0; index < before.length; index += 1) {
      expect(after[index]).toBe(before[index])
    }
    expect(reelDigits(renderer)).toEqual([0, 1, 0, 0])
    act(() => renderer.unmount())
  })
})

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}
