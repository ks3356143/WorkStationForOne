import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnimatedTabs } from './AnimatedTabs'

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true))
afterEach(() => vi.unstubAllGlobals())

describe('AnimatedTabs', () => {
  it('输出 tablist/tab/tabpanel、选中态与计数', () => {
    const html = renderToStaticMarkup(
      createElement(
        AnimatedTabs,
        {
          items: [
            { id: 'edit', label: '编辑' },
            { id: 'preview', label: '预览', count: 3 }
          ],
          value: 'preview',
          onChange: vi.fn(),
          layoutId: 'note-mode'
        },
        createElement('p', null, '内容')
      )
    )
    expect(html).toContain('role="tablist"')
    expect(html).toContain('role="tabpanel"')
    expect(html).toContain('aria-selected="true"')
    expect(html).toContain('预览')
    expect(html).toContain('w1-animatedtabcount')
  })

  it('连续切换时旧面板退出并 inert，新面板立即可交互', () => {
    const items = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' }
    ]
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(
        createElement(
          AnimatedTabs,
          { items, value: 'a', onChange: vi.fn(), layoutId: 'test-tabs' },
          '内容 A'
        )
      )
    })
    act(() => {
      renderer.update(
        createElement(
          AnimatedTabs,
          { items, value: 'b', onChange: vi.fn(), layoutId: 'test-tabs' },
          '内容 B'
        )
      )
    })
    const panels = renderer.root.findAll(
      (node) => typeof node.props['data-tab-content'] === 'string'
    )
    const oldPanel = panels.find((node) => node.props['data-tab-content'] === 'a')
    const newPanel = panels.find((node) => node.props['data-tab-content'] === 'b')
    expect(oldPanel?.props['data-active']).toBe('false')
    expect(oldPanel?.props.inert).toBe(true)
    expect(newPanel?.props['data-active']).toBe('true')
    expect(newPanel?.props.inert).toBe(false)
    act(() => renderer.unmount())
  })
})
