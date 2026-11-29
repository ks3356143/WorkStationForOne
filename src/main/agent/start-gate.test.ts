import { describe, expect, it } from 'vitest'
import { SessionStartGate } from './start-gate'

describe('SessionStartGate', () => {
  it('同一会话只允许一个启动预留，release 幂等', () => {
    const gate = new SessionStartGate()
    const release = gate.reserve('s1')
    expect(() => gate.reserve('s1')).toThrow(/还在进行中/)
    release()
    release()
    expect(() => gate.reserve('s1')).not.toThrow()
  })

  it('不同会话可并行预留', () => {
    const gate = new SessionStartGate()
    const releaseA = gate.reserve('a')
    const releaseB = gate.reserve('b')
    expect(gate.has('a')).toBe(true)
    expect(gate.has('b')).toBe(true)
    releaseA()
    releaseB()
  })
})
