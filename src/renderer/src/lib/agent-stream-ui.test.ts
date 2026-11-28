import { describe, expect, it } from 'vitest'
import { shouldShowStandaloneTyping, streamPresentation } from './agent-stream-ui'

describe('shouldShowStandaloneTyping', () => {
  it('运行中没有问题或流式消息时显示底部等待提示', () => {
    expect(
      shouldShowStandaloneTyping({ typing: true, hasQuestion: false, hasStreamingMessage: false })
    ).toBe(true)
  })

  it('已有流式消息时不再重复显示底部等待提示', () => {
    expect(
      shouldShowStandaloneTyping({ typing: true, hasQuestion: false, hasStreamingMessage: true })
    ).toBe(false)
  })

  it('有问题卡时不显示底部等待提示', () => {
    expect(
      shouldShowStandaloneTyping({ typing: true, hasQuestion: true, hasStreamingMessage: false })
    ).toBe(false)
  })

  it('非运行状态不显示底部等待提示', () => {
    expect(
      shouldShowStandaloneTyping({ typing: false, hasQuestion: false, hasStreamingMessage: false })
    ).toBe(false)
  })
})

describe('streamPresentation', () => {
  it('非流式状态始终为 idle', () => {
    expect(streamPresentation({ streaming: false, hasText: false })).toBe('idle')
    expect(streamPresentation({ streaming: false, hasText: true })).toBe('idle')
  })

  it('流式但尚无文本时为 waiting', () => {
    expect(streamPresentation({ streaming: true, hasText: false })).toBe('waiting')
  })

  it('流式且已有文本时为 text', () => {
    expect(streamPresentation({ streaming: true, hasText: true })).toBe('text')
  })
})
