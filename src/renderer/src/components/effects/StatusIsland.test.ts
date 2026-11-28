import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { StatusIsland } from './StatusIsland'

describe('StatusIsland 专注状态', () => {
  it('真实 DOM 文本与无障碍标签显示格式化的剩余时间', () => {
    const html = renderToStaticMarkup(
      createElement(StatusIsland, {
        state: { kind: 'focus', label: '专注中', count: 125, focusLabel: '写方案' },
        onActivate: vi.fn()
      })
    )

    expect(html).toContain('aria-label="专注中：写方案，点击打开专注"')
    expect(html).toContain('aria-label="02:05"')
    expect(html.replace(/<[^>]+>/g, '')).toContain('专注中02:05')
    expect(html).not.toContain('点击退出专注')
  })
})
