import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FocusOverlay } from './FocusOverlay'

afterEach(() => vi.unstubAllGlobals())

function renderOverlay(visible: boolean, motionOff = false): string {
  vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: false })) })
  vi.stubGlobal('document', { querySelector: vi.fn(() => (motionOff ? {} : null)) })
  return renderToStaticMarkup(
    createElement(FocusOverlay, {
      focus: { id: 'focus-test', label: '写方案', minutes: 25 },
      visible,
      onMinimize: vi.fn(),
      onRemainingChange: vi.fn(),
      onClose: vi.fn()
    })
  )
}

describe('FocusOverlay 可见性', () => {
  it('收起时保持挂载、隐藏且 inert，不暴露对话框语义', () => {
    const html = renderOverlay(false)
    expect(html).toContain('display:none')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('inert=""')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('>收起</button>')
  })

  it('motion-off 时不产生位移或透明度入场', () => {
    const html = renderOverlay(true, true)
    expect(html).not.toContain('opacity:0')
    expect(html).not.toContain('translateY')
  })

  it('可见时不隐藏、不 inert，并提供收起操作', () => {
    const html = renderOverlay(true)
    const root = html.slice(0, html.indexOf('>') + 1)
    expect(root).not.toContain('display:none')
    expect(root).not.toContain('aria-hidden="true"')
    expect(root).not.toContain('inert=""')
    expect(html).toContain('>收起</button>')
  })
})
