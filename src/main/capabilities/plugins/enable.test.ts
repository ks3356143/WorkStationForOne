import { afterEach, describe, expect, it, vi } from 'vitest'
import { enablePluginForAgent } from './enable'

const mocks = vi.hoisted(() => ({
  syncPluginSkills: vi.fn(),
  removeSyncedSkills: vi.fn(),
  setCodexPluginEnabled: vi.fn()
}))

vi.mock('./codex-skills', () => ({
  syncPluginSkills: mocks.syncPluginSkills,
  removeSyncedSkills: mocks.removeSyncedSkills
}))

vi.mock('./codex-config', () => ({
  setCodexPluginEnabled: mocks.setCodexPluginEnabled
}))

afterEach(() => {
  vi.restoreAllMocks()
  mocks.syncPluginSkills.mockReset()
  mocks.removeSyncedSkills.mockReset()
  mocks.setCodexPluginEnabled.mockReset()
})

describe('enablePluginForAgent', () => {
  it('Codex 插件启用时同步技能失败会记日志但仍写入启用状态', () => {
    mocks.syncPluginSkills.mockReturnValue({
      synced: [],
      removed: [],
      errors: ['demo: EACCES']
    })
    const setPluginEnabled = vi.fn()
    const center = {
      repository: {
        findPlugin: vi.fn(() => ({ id: 'p@m', installPath: 'C:/x' })),
        setPluginEnabled
      },
      codexHome: 'C:/codex-home',
      agentDir: 'C:/app'
    } as never
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    enablePluginForAgent(center, 'p@m', 'codex', true)
    expect(log).toHaveBeenCalledWith(expect.stringContaining('同步 Codex 技能失败'))
    expect(setPluginEnabled).toHaveBeenCalledWith('p@m', true, undefined, 'codex')
  })

  it('Codex 含 hooks / MCP 的未信任插件启用需要确认信任', () => {
    mocks.syncPluginSkills.mockReturnValue({ synced: [], removed: [], errors: [] })
    const setPluginEnabled = vi.fn()
    const center = {
      repository: {
        findPlugin: vi.fn(() => ({
          id: 'risky@m',
          installPath: 'C:/x',
          hasHooks: true,
          hasMcp: false,
          trusted: false
        })),
        setPluginEnabled
      },
      codexHome: 'C:/codex-home',
      agentDir: 'C:/app'
    } as never
    expect(() => enablePluginForAgent(center, 'risky@m', 'codex', true)).toThrow(/信任/)
    expect(mocks.setCodexPluginEnabled).not.toHaveBeenCalled()

    enablePluginForAgent(center, 'risky@m', 'codex', true, true)
    expect(mocks.setCodexPluginEnabled).toHaveBeenCalledWith(
      'C:/codex-home',
      'risky',
      'm',
      true,
      'C:/app'
    )
    expect(setPluginEnabled).toHaveBeenCalledWith('risky@m', true, true, 'codex')
  })
})
