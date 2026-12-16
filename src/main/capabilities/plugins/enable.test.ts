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
})
