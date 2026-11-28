import { describe, expect, it } from 'vitest'
import { springLayoutTransition } from './spring-layout'

describe('spring layout transition', () => {
  it('减少动效时归零，正常时使用可配置弹簧', () => {
    expect(springLayoutTransition(true)).toEqual({ duration: 0 })
    expect(springLayoutTransition(false, { stiffness: 200, damping: 20 })).toEqual({
      type: 'spring',
      stiffness: 200,
      damping: 20
    })
  })
})
