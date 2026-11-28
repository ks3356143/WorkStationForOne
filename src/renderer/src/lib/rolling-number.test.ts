import { describe, expect, it } from 'vitest'
import { rollingCharacters } from './rolling-number'

describe('rollingCharacters', () => {
  it('空字符串返回空数组', () => {
    expect(rollingCharacters('')).toEqual([])
  })

  it('数字转成滚轮字符并从右往左编号', () => {
    expect(rollingCharacters('307')).toEqual([
      { key: 'digit-2', char: '3', digit: 3 },
      { key: 'digit-1', char: '0', digit: 0 },
      { key: 'digit-0', char: '7', digit: 7 }
    ])
  })

  it('负号、小数点、冒号、分隔符与单位保持静态', () => {
    expect(rollingCharacters('-12:34.5 分')).toEqual([
      { key: 'static-0', char: '-', digit: null },
      { key: 'digit-4', char: '1', digit: 1 },
      { key: 'digit-3', char: '2', digit: 2 },
      { key: 'static-3', char: ':', digit: null },
      { key: 'digit-2', char: '3', digit: 3 },
      { key: 'digit-1', char: '4', digit: 4 },
      { key: 'static-6', char: '.', digit: null },
      { key: 'digit-0', char: '5', digit: 5 },
      { key: 'static-8', char: ' ', digit: null },
      { key: 'static-9', char: '分', digit: null }
    ])
  })

  it('位数增加时保留个位与十位的 key', () => {
    const ones = rollingCharacters('9')[0]
    const tensAndOnes = rollingCharacters('19')
    const hundredsTensAndOnes = rollingCharacters('219')

    expect(ones.key).toBe('digit-0')
    expect(tensAndOnes.map((item) => item.key)).toEqual(['digit-1', 'digit-0'])
    expect(hundredsTensAndOnes.map((item) => item.key)).toEqual(['digit-2', 'digit-1', 'digit-0'])
    expect(tensAndOnes[1].key).toBe(hundredsTensAndOnes[2].key)
  })

  it('负小数增加位数时保留个位 key 并更新文本', () => {
    expect(rollingCharacters('-1.2')).toEqual([
      { key: 'static-0', char: '-', digit: null },
      { key: 'digit-1', char: '1', digit: 1 },
      { key: 'static-2', char: '.', digit: null },
      { key: 'digit-0', char: '2', digit: 2 }
    ])
    expect(rollingCharacters('-12.3')).toEqual([
      { key: 'static-0', char: '-', digit: null },
      { key: 'digit-2', char: '1', digit: 1 },
      { key: 'digit-1', char: '2', digit: 2 },
      { key: 'static-3', char: '.', digit: null },
      { key: 'digit-0', char: '3', digit: 3 }
    ])
  })

  it('倒计时跨分钟保持四个数字位 key 不变', () => {
    const before = rollingCharacters('59:59')
    const after = rollingCharacters('01:00')
    expect(before.map((item) => item.key)).toEqual(after.map((item) => item.key))
    expect(after.map((item) => item.char).join('')).toBe('01:00')
  })

  it('9 到 19 新增十位且个位继续复用原 key', () => {
    const before = rollingCharacters('9')
    const after = rollingCharacters('19')
    expect(after.map((item) => item.key)).toEqual(['digit-1', 'digit-0'])
    expect(after[1].key).toBe(before[0].key)
    expect(after.map((item) => item.char).join('')).toBe('19')
  })

  it('分组数字的小数位与千分位保持各自位置', () => {
    expect(rollingCharacters('1,024.50')).toEqual([
      { key: 'digit-5', char: '1', digit: 1 },
      { key: 'static-1', char: ',', digit: null },
      { key: 'digit-4', char: '0', digit: 0 },
      { key: 'digit-3', char: '2', digit: 2 },
      { key: 'digit-2', char: '4', digit: 4 },
      { key: 'static-5', char: '.', digit: null },
      { key: 'digit-1', char: '5', digit: 5 },
      { key: 'digit-0', char: '0', digit: 0 }
    ])
  })

  it('没有数字的文本全部静态且 key 唯一', () => {
    const characters = rollingCharacters('暂无记录')

    expect(characters.every((item) => item.digit === null)).toBe(true)
    expect(new Set(characters.map((item) => item.key)).size).toBe(characters.length)
  })
})
