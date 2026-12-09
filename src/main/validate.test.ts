import { describe, expect, it } from 'vitest'
import { assertPathString } from './validate'

describe('assertPathString', () => {
  it('去掉首尾空白后返回，保留路径内部空格', () => {
    expect(assertPathString('  src/main/index.ts  ', '文件路径', 100)).toBe('src/main/index.ts')
    expect(assertPathString('a b/c d.txt', '文件路径', 100)).toBe('a b/c d.txt')
  })

  it('拒绝非字符串、空路径与超长路径', () => {
    expect(() => assertPathString(42, '文件路径', 100)).toThrow('文件路径无效')
    expect(() => assertPathString(null, '文件路径', 100)).toThrow('文件路径无效')
    expect(() => assertPathString('', '文件路径', 100)).toThrow('文件路径无效')
    expect(() => assertPathString('   ', '文件路径', 100)).toThrow('文件路径无效')
    expect(() => assertPathString('x'.repeat(101), '文件路径', 100)).toThrow('文件路径过长')
  })
})
