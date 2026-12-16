import type { PluginAgent } from '@shared/ipc'
import type { CapabilityCenter } from '../index'
import { splitPluginId } from './components'
import { setCodexPluginEnabled } from './codex-config'
import { removeSyncedSkills, syncPluginSkills } from './codex-skills'

/**
 * 按 Agent 启停技能：Claude 走插件服务（含 hooks/MCP 信任门），
 * Codex 改写私有 config.toml 的 enabled 并同步 / 删除 CODEX_HOME/skills 副本。
 * 插件启停 IPC 与专家激活共用，避免两条路径漂移。
 */
export function enablePluginForAgent(
  center: CapabilityCenter,
  id: string,
  agent: PluginAgent,
  enabled: boolean,
  trust = false
): void {
  const plugin = center.repository.findPlugin(id, agent)
  if (!plugin) throw new Error('插件未安装')
  const risky = plugin.hasHooks || plugin.hasMcp
  if (enabled && risky && !plugin.trusted && !trust) {
    throw new Error('这个插件包含 hooks 或 MCP，需要先确认信任')
  }
  if (agent === 'codex') {
    const { name, market } = splitPluginId(id)
    setCodexPluginEnabled(center.codexHome, name, market, enabled, center.agentDir)
    if (enabled) {
      const sync = syncPluginSkills({
        codexHome: center.codexHome,
        pluginRoot: plugin.installPath,
        pluginId: id
      })
      if (sync.errors.length > 0) {
        console.error(`[capability] 同步 Codex 技能失败：${id} · ${sync.errors.join('；')}`)
      }
    } else {
      removeSyncedSkills(center.codexHome, id)
    }
    center.repository.setPluginEnabled(id, enabled, enabled && risky ? true : undefined, agent)
    return
  }
  center.plugins.setEnabled(id, enabled, trust)
}
