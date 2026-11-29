import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { m } from 'motion/react'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { motionDisabled } from '../../lib/motion'
import { SpringLayout } from './SpringLayout'

vi.mock('../../lib/motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/motion')>()),
  motionDisabled: vi.fn()
}))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(motionDisabled).mockReturnValue(false)
})
afterEach(() => vi.unstubAllGlobals())

describe('SpringLayout', () => {
  it('保留调用方类名、id 与内容', () => {
    const html = renderToStaticMarkup(
      createElement(SpringLayout, { id: 'sheet', className: 'wide' }, '设置')
    )
    expect(html).toContain('id="sheet"')
    expect(html).toContain('class="wide"')
    expect(html).toContain('设置')
  })

  it('仅在启用动效时传递共享布局 id', () => {
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(createElement(SpringLayout, { layoutId: 'planning-task-a' }, '任务'))
    })
    expect(renderer.root.findByType(m.div).props.layoutId).toBe('planning-task-a')

    vi.mocked(motionDisabled).mockReturnValue(true)
    act(() => {
      renderer.update(createElement(SpringLayout, { layoutId: 'planning-task-a' }, '任务'))
    })
    expect(renderer.root.findByType(m.div).props.layoutId).toBeUndefined()
    act(() => renderer.unmount())
  })
})
