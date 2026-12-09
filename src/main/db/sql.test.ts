import { describe, expect, it } from 'vitest'
import { quoteIdentifier } from './sql'

describe('quoteIdentifier', () => {
  it('给路径加单引号并把内部单引号翻倍', () => {
    expect(quoteIdentifier('C:/data/workstation.db')).toBe("'C:/data/workstation.db'")
    expect(quoteIdentifier("C:/it's/workstation.db")).toBe("'C:/it''s/workstation.db'")
  })

  it('连续单引号全部转义，不会提前闭合字面量', () => {
    expect(quoteIdentifier("a''b")).toBe("'a''''b'")
  })
})
