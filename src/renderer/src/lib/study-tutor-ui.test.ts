import { describe, expect, it } from 'vitest'
import { contextChipLabel, suggestPrompts, threadTimeLabel } from './study-tutor-ui'

describe('study-tutor-ui', () => {
  it('上下文标签文案区分卡片、科目与自由提问', () => {
    expect(contextChipLabel({ mode: 'card', cardTitle: '导数' })).toBe('当前卡片：导数')
    expect(contextChipLabel({ mode: 'subject', subject: '数学' })).toBe('当前科目：数学')
    expect(contextChipLabel({ mode: 'free' })).toBe('自由提问')
  })

  it('绑定卡片时给出解释/变式/口诀快捷提问，自由模式下给普通提示', () => {
    const cardPrompts = suggestPrompts({ mode: 'card', cardTitle: '导数' })
    expect(cardPrompts.length).toBeGreaterThanOrEqual(3)
    expect(cardPrompts[0]).toContain('解释')
    expect(suggestPrompts({ mode: 'subject', subject: '英语' })[0]).toContain('英语')
    expect(suggestPrompts({ mode: 'free' })).toHaveLength(3)
  })

  it('会话时间标签按当天与非当天区分', () => {
    const now = new Date('2026-12-29T12:00:00').getTime()
    const sameDay = new Date('2026-12-29T09:05:00').getTime()
    expect(threadTimeLabel(sameDay, now)).toBe('09:05')
    expect(threadTimeLabel(now - 3 * 86400_000, now)).toContain('2026')
  })
})
