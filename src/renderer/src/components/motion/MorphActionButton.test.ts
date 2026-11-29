import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { m } from 'motion/react'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { motionDisabled } from '../../lib/motion'
import { MorphActionButton } from './MorphActionButton'

vi.mock('../../lib/motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/motion')>()),
  motionDisabled: vi.fn()
}))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(motionDisabled).mockReturnValue(false)
})
afterEach(() => vi.unstubAllGlobals())

const states = {
  send: { label: '发送' },
  stop: { label: '停止', tone: 'danger' as const },
  waiting: { label: '停止中', disabled: true }
}

describe('MorphActionButton', () => {
  it('单个按钮节点随状态更新无障碍标签与危险态', () => {
    const html = renderToStaticMarkup(
      createElement(MorphActionButton, {
        state: 'stop',
        states,
        onAction: vi.fn(),
        layoutId: 'composer-action'
      })
    )
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toContain('aria-label="停止"')
    expect(html).toContain('data-tone="danger"')
    expect(html).toContain('data-morph-root="true"')
  })

  it('仅在启用动效时传递共享布局 id', () => {
    const props = { state: 'send', states, onAction: vi.fn(), layoutId: 'composer-action' }
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(createElement(MorphActionButton, props))
    })
    expect(renderer.root.findByType(m.button).props.layoutId).toBe('composer-action')

    vi.mocked(motionDisabled).mockReturnValue(true)
    act(() => renderer.update(createElement(MorphActionButton, props)))
    expect(renderer.root.findByType(m.button).props.layoutId).toBeUndefined()
    act(() => renderer.unmount())
  })

  it('禁用态不触发动作', () => {
    const onAction = vi.fn()
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(
        createElement(MorphActionButton, {
          state: 'waiting',
          states,
          onAction,
          layoutId: 'composer-action'
        })
      )
    })
    act(() => renderer.root.findByType('button').props.onClick())
    expect(onAction).not.toHaveBeenCalled()
    act(() => renderer.unmount())
  })

  it('外部 disabled 与状态内 disabled 都不触发动作', () => {
    const onAction = vi.fn()
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(
        createElement(MorphActionButton, {
          state: 'send',
          states,
          onAction,
          layoutId: 'composer-action',
          disabled: true
        })
      )
    })
    act(() => renderer.root.findByType('button').props.onClick())
    expect(onAction).not.toHaveBeenCalled()
    act(() => renderer.unmount())
  })
})
