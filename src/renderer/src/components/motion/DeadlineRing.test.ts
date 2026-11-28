import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DeadlineRing } from './DeadlineRing'

describe('DeadlineRing', () => {
  it('输出可读剩余时间与辅助 SVG，不把 SVG 当成唯一信息源', () => {
    vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: true })) })
    const html = renderToStaticMarkup(
      createElement(DeadlineRing, { expiresAt: Date.now() + 30000 })
    )
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="剩余')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('w1-deadlinering')
    vi.unstubAllGlobals()
  })
})
