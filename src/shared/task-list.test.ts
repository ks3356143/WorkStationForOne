import { describe, expect, it } from 'vitest'
import { listNameError } from './task-list'

describe('listNameError', () => {
  it('拒绝空名、超长与同名合并', () => {
    expect(listNameError('', ['工作'], '')).toBe('清单名不能为空')
    expect(listNameError('x'.repeat(81), ['工作'], '')).toBe('清单名最多 80 字')
    expect(listNameError('学习', ['工作', '学习'], '工作')).toBe('已存在同名清单')
    expect(listNameError('工作', ['工作', '学习'], '工作')).toBeNull()
    expect(listNameError('工作流', ['工作', '学习'], '工作')).toBeNull()
  })
})
