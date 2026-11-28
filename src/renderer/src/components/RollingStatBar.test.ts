import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RollingStatBar } from './RollingStatBar'

describe('RollingStatBar', () => {
  it('数字使用 RollingNumber，条带使用左侧原点 scaleX', () => {
    const html = renderToStaticMarkup(
      createElement(RollingStatBar, { label: '平均心情', value: 3, max: 5 })
    )

    expect(html).toContain('class="w1-rollstat"')
    expect(html).toContain('aria-label="3"')
    expect(html).toContain('transform:scaleX(0.6)')
    expect(html).toContain('class="w1-rollstattrack" aria-hidden="true"')
  })

  it('夹住越界比例', () => {
    expect(
      renderToStaticMarkup(createElement(RollingStatBar, { label: '完成率', value: 120, max: 100 }))
    ).toContain('transform:scaleX(1)')
    expect(
      renderToStaticMarkup(createElement(RollingStatBar, { label: '完成率', value: -1, max: 100 }))
    ).toContain('transform:scaleX(0)')
  })

  it('上限无效时条带为空', () => {
    expect(
      renderToStaticMarkup(createElement(RollingStatBar, { label: '专注', value: 20, max: 0 }))
    ).toContain('transform:scaleX(0)')
  })

  it('支持自定义格式与色调类名', () => {
    const html = renderToStaticMarkup(
      createElement(RollingStatBar, {
        label: '近 30 天',
        value: 75,
        max: 100,
        format: (value) => `${value}%`,
        className: 'w1-rollstat-habit'
      })
    )

    expect(html).toContain('class="w1-rollstat w1-rollstat-habit"')
    expect(html).toContain('aria-label="75%"')
    expect(html).toContain('transform:scaleX(0.75)')
  })
})
