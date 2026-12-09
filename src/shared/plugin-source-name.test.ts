import { describe, expect, it } from 'vitest'
import { assertSourceName } from './plugin-source-name'

describe('assertSourceName', () => {
  it('接受 ASCII slug，去掉首尾空白', () => {
    expect(assertSourceName('community')).toBe('community')
    expect(assertSourceName('  wsfo-official  ')).toBe('wsfo-official')
  })

  it('拒绝空名、超长与非法字符', () => {
    expect(() => assertSourceName('')).toThrow(/不能为空/)
    expect(() => assertSourceName('a'.repeat(61))).toThrow(/过长/)
    expect(() => assertSourceName('bad name!')).toThrow(/字符/)
  })
})
