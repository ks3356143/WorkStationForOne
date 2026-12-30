import { describe, expect, it } from 'vitest'
import { MAX_EXTRACTED_CARDS, extractQaPairs } from './learning-qa-extract'

describe('extractQaPairs', () => {
  it('识别「问：/问题1：」与「答：」成对块，跳过纯说明文字', () => {
    const text = [
      '给你两道练习：',
      '**问 1：** 什么是边际效用递减？',
      '**答：** 连续消费同一商品时，每多一单位带来的效用增量递减。',
      '',
      '2. 问题：GDP 包含二手交易吗？',
      '答案：一般不包含，避免重复计算。'
    ].join('\n')
    const pairs = extractQaPairs(text)
    expect(pairs).toEqual([
      { front: '什么是边际效用递减？', back: '连续消费同一商品时，每多一单位带来的效用增量递减。' },
      { front: 'GDP 包含二手交易吗？', back: '一般不包含，避免重复计算。' }
    ])
  })

  it('支持列表形式的题目后带 - 答案：', () => {
    const text = ['1. 泰勒展开在 x=0 处叫什么？\n   - 答案：麦克劳林展开'].join('\n')
    expect(extractQaPairs(text)).toEqual([
      { front: '泰勒展开在 x=0 处叫什么？', back: '麦克劳林展开' }
    ])
  })

  it('没有「答」标签的普通回复返回空数组，不硬拆普通问答聊天', () => {
    expect(extractQaPairs('你好，导数就是变化率。')).toEqual([])
    expect(extractQaPairs('Q: 只问了没答\n后续解释一下')).toEqual([])
  })

  it('剥离挖空语法或多余格式时不乱断，最多返回上限张数', () => {
    const many = Array.from(
      { length: MAX_EXTRACTED_CARDS + 10 },
      (_, i) => `Q: 题目${i}\nA: 答案${i}`
    ).join('\n\n')
    expect(extractQaPairs(many)).toHaveLength(MAX_EXTRACTED_CARDS)
  })
})
