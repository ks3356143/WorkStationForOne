import { describe, expect, it } from 'vitest'
import type { AgentCapabilityRuntime } from '../capabilities'
import { loadToolSurface } from './tool-surface'

describe('loadToolSurface', () => {
  it('无能力中心时返回空策略', async () => {
    await expect(loadToolSurface(undefined, 'claude')).resolves.toEqual({
      disabledClaudeTools: [],
      codexFlags: [],
      codexDeniedTools: [],
      priorityPrompt: ''
    })
  })

  it('nativePolicy 或 priorityPrompt 读取失败不得默认启用', async () => {
    const base = { disabledClaudeTools: [], codexFlags: [], codexDeniedTools: [] }
    await expect(
      loadToolSurface(
        {
          toolSurface: {
            nativePolicy: () => {
              throw new Error('db locked')
            },
            priorityPrompt: () => ''
          }
        } as unknown as AgentCapabilityRuntime,
        'claude'
      )
    ).rejects.toThrow(/本轮未启动/)

    await expect(
      loadToolSurface(
        {
          toolSurface: {
            nativePolicy: () => base,
            priorityPrompt: () => {
              throw new Error('db locked')
            }
          }
        } as unknown as AgentCapabilityRuntime,
        'codex'
      )
    ).rejects.toThrow(/本轮未启动/)
  })
})
