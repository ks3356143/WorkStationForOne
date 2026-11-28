import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SpringAccordion } from './SpringAccordion'

describe('SpringAccordion', () => {
  it('展开时输出稳定区域 id，内部文本更新不改变区域身份', () => {
    const html = renderToStaticMarkup(
      createElement(SpringAccordion, {
        open: true,
        id: 'repeat-params',
        // biome-ignore lint/correctness/noChildrenProp: React 19 createElement 类型仍要求 children 位于 props
        children: createElement('input', { 'aria-label': '重复间隔天数' })
      })
    )
    expect(html).toContain('id="repeat-params"')
    expect(html).toContain('role="region"')
    expect(html).toContain('aria-label="重复间隔天数"')
  })

  it('关闭时不渲染条件内容', () => {
    vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: true })) })
    const html = renderToStaticMarkup(
      createElement(SpringAccordion, {
        open: false,
        id: 'repeat-params',
        // biome-ignore lint/correctness/noChildrenProp: React 19 createElement 类型仍要求 children 位于 props
        children: '内容'
      })
    )
    expect(html).not.toContain('role="region"')
    expect(html).not.toContain('内容')
    vi.unstubAllGlobals()
  })
})
