import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SpringLayout } from './SpringLayout'

describe('SpringLayout', () => {
  it('保留调用方类名、id 与内容', () => {
    const html = renderToStaticMarkup(
      createElement(SpringLayout, { id: 'sheet', className: 'wide' }, '设置')
    )
    expect(html).toContain('id="sheet"')
    expect(html).toContain('class="wide"')
    expect(html).toContain('设置')
  })
})
